"""Pre-ship check for a RankRGV client site. Same file in every client repo;
everything site-specific lives in ../site.json and ../known-issues.json.

  python .claude/skills/verify/scripts/verify.py              build, then check everything
  python .claude/skills/verify/scripts/verify.py --no-build   reuse the current build
  python .claude/skills/verify/scripts/verify.py --pages home,contact-us   browser part on these pages only

  python .claude/skills/verify/scripts/verify.py --install-hook   make every git push from this clone run the check

Safety: the browser can only reach a local copy of the build. Every outside request
is blocked, and form posts get a fake reply, so no test lead is ever sent.
Exit code: 0 = no new problems, 1 = new problems, 2 = the check itself could not run.
"""
import argparse, asyncio, hashlib, json, re, shutil, subprocess, sys, tempfile, threading, time
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, unquote_plus, urljoin, urlsplit

from bs4 import BeautifulSoup

SKILL = Path(__file__).resolve().parent.parent
REPO = SKILL.parent.parent.parent
CFG = json.loads((SKILL / "site.json").read_text(encoding="utf-8"))
KNOWN = json.loads((SKILL / "known-issues.json").read_text(encoding="utf-8"))
DIST = REPO / CFG["dist"]
OUT = Path(tempfile.gettempdir()) / "rankrgv-verify" / CFG["name"]
WORDS = Path.home() / ".claude" / "hooks" / "anti-ai-words.json"
VIEWPORTS = {"phone": (390, 844), "desktop": (1440, 900)}
PLACEHOLDER = re.compile(r"\[TBD|lorem ipsum|\[object Object\]|\bundefined\b|\bNaN\b|\{\{|TODO:", re.I)
DAY = r"\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*"
PHONE = re.compile(r"(?<![\d/.-])(?:\+?1[\s.-]?)?\(?([2-9]\d{2})\)?[\s.-]?(\d{3})[\s.-](\d{4})(?!\d)")

issues, notes = [], []


def issue(check, page, detail):
    row = {"check": check, "page": page, "detail": " ".join(str(detail).split())[:300]}
    if row not in issues:
        issues.append(row)


# ---------- the build, served the way Vercel serves it ----------
def load_redirects():
    rows = []
    for r in json.loads((REPO / "vercel.json").read_text(encoding="utf-8")).get("redirects", []):
        if r.get("has") or r.get("missing"):
            continue
        rx = re.sub(r"/:\w+\*", "(?:/.*)?", r["source"])
        rx = re.sub(r":\w+", "[^/]+", rx)
        rows.append((re.compile("^" + rx + "$"), r["source"], r["destination"]))
    return rows


REDIRECTS = load_redirects()


def redirect_for(path):
    return next((dest for rx, _, dest in REDIRECTS if rx.match(path)), None)


def file_for(path):
    rel = unquote(path).strip("/")
    tries = [DIST / rel] if rel else []
    tries += [DIST / (rel + ".html")] if rel else []
    tries += [DIST / rel / "index.html"]
    return next((t for t in tries if t.is_file()), None)


def url_for(f):
    rel = f.relative_to(DIST).as_posix()
    if rel == "index.html":
        return "/"
    if rel.endswith("/index.html"):
        return "/" + rel[: -len("index.html")]
    return "/" + rel[: -len(".html")]


def html_pages():
    skip = set(CFG.get("skip_dirs", []))
    out = {}
    for f in sorted(DIST.rglob("*.html")):
        if f.relative_to(DIST).parts[0] in skip:
            continue
        html = f.read_text(encoding="utf-8")
        if "<body" in html and not re.search(r"<meta[^>]+http-equiv=.?refresh", html, re.I):  # skip redirect stubs
            out[url_for(f)] = html
    return out


def parse(html):
    return BeautifulSoup(html, "html.parser")


NETS = {}  # one entry per open browser tab, so the server knows which test a post belongs to


class Server(ThreadingHTTPServer):
    request_queue_size = 256  # the default of 5 drops images when many tabs load at once


class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        """A form that posts to the site's own /api. The real API code never runs here."""
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode("utf-8", "replace")
        net = NETS.get(self.headers.get("X-Verify-Tab"))
        if net:
            net.posts.append({"url": self.path, "body": raw + "\n" + unquote_plus(raw)})
        time.sleep(0.25)
        body = json.dumps({"ok": True}).encode()
        self.send_response(net.status if net else 500)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        dest = redirect_for(path)
        if dest:
            self.send_response(308)
            self.send_header("Location", dest)
            self.end_headers()
            return
        f = file_for(path)
        code = 200 if f else 404
        f = f or DIST / "404.html"
        body = f.read_bytes() if f.is_file() else b"not found"
        self.send_response(code)
        self.send_header("Content-Type", self.guess_type(str(f)))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionError):
            pass

    def log_message(self, *a):
        pass


# ---------- part 1: read the built files ----------
def main_text(soup):
    root = BeautifulSoup(str(soup.find("main") or soup.body), "html.parser")
    for t in root(["script", "style", "noscript", "svg", "template", "iframe"]):
        t.decompose()
    for t in root.select('[aria-hidden="true"]'):
        t.decompose()
    return root


def shingles(text, n=5):
    w = re.findall(r"\w+", text.lower())
    return {" ".join(w[i:i + n]) for i in range(max(0, len(w) - n + 1))}


def static_job(html):
    """Runs in its own process, next to the browser checks."""
    issues.clear(), notes.clear()
    static_checks({u: parse(h) for u, h in html.items()})
    return issues, notes


def static_checks(pages):
    site_host = urlsplit(CFG["site"]).netloc.removeprefix("www.")
    ids = {u: {t.get("id") for t in s.find_all(id=True)} for u, s in pages.items()}
    titles, texts, canon = defaultdict(list), {}, {}
    phones_ok = set(CFG["phones"])
    rules = []
    if WORDS.is_file():
        w = json.loads(WORDS.read_text(encoding="utf-8"))
        rules = [(re.compile(x, re.I), None) for x in w.get("words", [])]
        rules += [(re.compile(p[0], re.I), p[1]) for p in w.get("patterns", []) if isinstance(p, list)]
    else:
        notes.append(f"NOT CHECKED: banned words ({WORDS} is not on this machine).")

    def resolves(path):
        dest = redirect_for(path)
        return bool(file_for(urlsplit(dest).path) if dest and dest.startswith("/") else dest or file_for(path))

    for url, soup in pages.items():
        # links, images and files that must exist
        for tag, attr in (("a", "href"), ("img", "src"), ("source", "srcset"), ("img", "srcset"), ("link", "href"), ("script", "src")):
            for el in soup.find_all(tag, **{attr: True}):
                if tag == "link" and not set(el.get("rel", [])) & {"stylesheet", "icon", "preload", "apple-touch-icon", "modulepreload"}:
                    continue
                vals = [v.strip().split(" ")[0] for v in el[attr].split(",")] if attr == "srcset" else [el[attr].strip()]
                for v in vals:
                    if not v or re.match(r"(tel|mailto|sms|data|javascript|blob|whatsapp):", v):
                        continue
                    p = urlsplit(urljoin(CFG["site"].rstrip("/") + url, v))
                    if p.netloc.removeprefix("www.") != site_host:
                        continue
                    if not resolves(p.path):
                        issue("broken-link", url, f"{v} does not exist")
                    elif p.fragment and tag == "a":
                        f = file_for(p.path)
                        target = url_for(f) if f and f.suffix == ".html" else None
                        if target in ids and unquote(p.fragment) not in ids[target] | {"top"}:
                            issue("broken-anchor", url, f"{v}: no section with that id")
        # phone numbers
        for a in soup.select('a[href^="tel:"]'):
            d = re.sub(r"\D", "", a["href"])[-10:]
            if d not in phones_ok:
                issue("wrong-phone", url, f"tap-to-call goes to {a['href']}")
        root = main_text(soup)
        text = texts[url] = " ".join(root.get_text(" ").split())
        body = BeautifulSoup(str(soup.body), "html.parser")
        for t in body(["script", "style", "noscript", "svg"]):
            t.decompose()
        full = body.get_text(" ")
        for m in PHONE.finditer(full):
            if "".join(m.groups()) not in phones_ok | set(CFG.get("other_phones", {})):
                issue("wrong-phone", url, f"text shows {m.group(0)}")
        # page basics
        title = soup.title.get_text(strip=True) if soup.title else ""
        titles[title].append(url)
        h1 = soup.find_all("h1")
        if not title:
            issue("page-basics", url, "no title")
        utility = url in CFG.get("utility_pages", [])
        if len(h1) != 1 and not (utility and h1):
            issue("page-basics", url, f"{len(h1)} H1 headings (should be 1)")
        if not utility and not (soup.find("meta", attrs={"name": "description"}) or {}).get("content"):
            issue("page-basics", url, "no meta description")
        c = soup.find("link", rel="canonical")
        canon[url] = c["href"] if c else None
        want = CFG["site"].rstrip("/") + url
        if not utility and (canon[url] or "").rstrip("/") != want.rstrip("/"):
            issue("page-basics", url, f"canonical is {canon[url]}, expected {want}")
        for img in soup.find_all("img"):
            if not img.has_attr("alt"):
                issue("page-basics", url, f"image has no alt attribute: {img.get('src', '')[:90]}")
        # structured data
        for s in soup.find_all("script", type="application/ld+json"):
            try:
                data = json.loads(s.string or "")
            except ValueError as e:
                issue("schema", url, f"JSON-LD does not parse: {e}")
                continue
            for tel in re.findall(r'"telephone": "([^"]+)"', json.dumps(data, ensure_ascii=False)):
                if re.sub(r"\D", "", tel)[-10:] not in phones_ok:
                    issue("wrong-phone", url, f"JSON-LD telephone is {tel}")
        # copy
        for m in PLACEHOLDER.finditer(full):
            issue("placeholder", url, f"visible text contains '{full[max(0, m.start() - 30):m.end() + 30]}'")
        own = BeautifulSoup(str(root), "html.parser")
        for q in own.select(CFG.get("quotes_selector", "blockquote")):
            q.decompose()  # customers' own words are never edited
        own = " ".join(own.get_text(" ").split())
        for m in re.finditer(r"[\u2013\u2014]", own):
            days = re.search(DAY + r"\s?$", own[:m.start()], re.I) and re.match(r"\s?" + DAY, own[m.end():], re.I)
            if not days and not re.search(r"(\d|[ap]\.?\s?m\.?)\s?$", own[:m.start()], re.I):  # number, time and weekday ranges are fine
                issue("copy", url, f"dash in copy: '{own[max(0, m.start() - 35):m.end() + 35]}'")
        for rx, label in rules:
            if "dash" in (label or ""):
                continue  # already covered above
            for m in rx.finditer(own):
                issue("copy", url, f"{label or 'banned word'}: '{own[max(0, m.start() - 30):m.end() + 30]}'")
        # every form must be one we test
        for f in soup.find_all("form"):
            if not any(t["page"] == url and t["id"] == f.get("id") for t in CFG["forms"]):
                issue("untested-form", url, f"form '{f.get('id')}' is not in site.json")

    for t, us in titles.items():
        if t and len(us) > 1:
            issue("page-basics", us[0], f"same title as {', '.join(us[1:4])}: '{t}'")

    # language pairs must point at real pages and back at each other
    for url, soup in pages.items():
        for l in soup.find_all("link", rel="alternate", hreflang=True):
            other = file_for(urlsplit(l["href"]).path)
            if not other:
                issue("language-pair", url, f"hreflang {l['hreflang']} points to a missing page: {l['href']}")
                continue
            o = url_for(other)
            if o != url and o in pages and canon[url] and canon[url].rstrip("/") not in {
                    x["href"].rstrip("/") for x in pages[o].find_all("link", rel="alternate", hreflang=True)}:
                issue("language-pair", url, f"{o} does not link back")

    # sitemap
    sm = DIST / CFG.get("sitemap", "sitemap.xml")
    if not sm.is_file():
        issue("sitemap", "-", f"{sm.name} is missing")
    else:
        locs = re.findall(r"<loc>([^<]+)</loc>", sm.read_text(encoding="utf-8"))
        listed = {urlsplit(x).path.rstrip("/") or "/" for x in locs}
        for p in sorted(listed):
            if not file_for(p):
                issue("sitemap", p, "listed but the page does not exist")
        missing = {u.rstrip("/") or "/" for u in pages} - listed - {u.rstrip("/") or "/" for u in CFG.get("not_in_sitemap", [])}
        for p in sorted(missing):
            issue("sitemap", p, "page is not in the sitemap")
        for p in sorted({u.rstrip("/") for u in CFG.get("not_in_sitemap", [])} & listed):
            issue("sitemap", p, "should stay out of the sitemap")

    for rx, src, dest in REDIRECTS:
        if dest.startswith("/") and not resolves(urlsplit(dest).path):
            issue("broken-redirect", src, f"goes to {dest}, which does not exist")

    # thin / cloned pages: shared 5-word runs, after removing site-wide boilerplate
    use = {u: shingles(t) for u, t in texts.items() if u not in CFG.get("utility_pages", [])}
    df = Counter(s for v in use.values() for s in v)
    boiler = {s for s, c in df.items() if c >= max(3, 0.6 * len(use))}
    use = {u: v - boiler for u, v in use.items()}
    worst = []
    for u, a in use.items():
        best = max(((len(a & b) / len(a), v) for v, b in use.items() if v != u and a), default=(0, None))
        worst.append((best[0], u, best[1]))
        if best[0] > 0.5:
            issue("cloned-page", u, f"{best[0]:.0%} of its copy is also on {best[1]}")
    worst.sort(reverse=True)
    if worst:
        notes.append("Closest page pairs: " + "; ".join(f"{u} vs {v} {p:.0%}" for p, u, v in worst[:3]) + " (limit 50%).")


# ---------- part 2: open the pages in a real browser ----------
PAGE_JS = """(callSelector) => {
  const vw = document.documentElement.clientWidth, out = {wide: [], cut: [], broken: [], uneven: []};
  const shown = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 1 && r.height > 1 && +s.opacity > 0.01; };
  const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/)[0] : '') + ' "' + (e.innerText || e.alt || '').trim().slice(0, 40) + '"';
  const clipped = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (s.overflowX !== 'visible' || s.position === 'fixed') return true; } return false; };
  for (const e of document.body.querySelectorAll('*')) {
    if (!shown(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.right > vw + 1 && r.left < vw && getComputedStyle(e).position !== 'fixed' && !clipped(e)) out.wide.push(name(e) + ' sticks out ' + Math.round(r.right - vw) + 'px');
    if (/^(H1|H2|H3|BUTTON)$/.test(e.tagName) || e.matches('a[class*=btn]')) {
      if (e.innerText && e.scrollWidth > e.clientWidth + 2 && e.clientWidth && getComputedStyle(e).display !== 'inline') out.cut.push(name(e));
    }
  }
  // a button whose label wraps to two lines must be centered, not pushed left
  for (const e of document.querySelectorAll('button, a[class*=btn]')) {
    if (!shown(e) || !e.innerText || e.querySelector('svg, img')) continue;
    const g = document.createRange(); g.selectNodeContents(e);
    const lines = [...new Map([...g.getClientRects()].map((r) => [Math.round(r.top), r])).values()], b = e.getBoundingClientRect();
    if (lines.length < 2 || getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(e).borderTopWidth === '0px') continue;
    if (lines.some((r) => Math.abs((r.left - b.left) - (b.right - r.right)) > 12)) out.uneven.push(name(e));
  }
  for (const i of document.images) if (i.currentSrc && i.currentSrc.startsWith(location.origin) && i.complete && !i.naturalWidth) out.broken.push(i.currentSrc.replace(location.origin, ''));
  out.pageWide = document.documentElement.scrollWidth - vw;
  out.call = [...document.querySelectorAll(callSelector)].some((e) => { const r = e.getBoundingClientRect(); return shown(e) && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= vw + 1; });
  return out;
}"""
SCROLL_JS = """async () => {
  const step = innerHeight * 0.8, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let y = 0; y < document.documentElement.scrollHeight; y += step) { scrollTo({top: y, behavior: 'instant'}); await wait(25); }
  await Promise.race([Promise.all([...document.images].filter((i) => i.getClientRects().length).map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))), wait(1500)]);
  scrollTo({top: 0, behavior: 'instant'}); await wait(300);
}"""
SPY_JS = "window.__leads = []; window.gtag = (...a) => window.__leads.push(['gtag', ...a]); window.fbq = (...a) => window.__leads.push(['fbq', ...a]);"


class Net:
    """Outside requests: form posts get a fake reply, everything else is blocked."""

    def __init__(self, base):
        self.base, self.posts, self.status, self.missing = base, [], 200, []
        self.get_endpoint = None  # set while testing a form that sends its answers in the address (method="get")

    async def __call__(self, route):
        q = route.request
        if self.get_endpoint and q.is_navigation_request() and q.url.split("?")[0] == self.get_endpoint:
            query = urlsplit(q.url).query
            self.posts.append({"url": self.get_endpoint, "body": query + "\n" + unquote_plus(query)})
            await route.fulfill(status=200, content_type="text/html", body="<p>verify: stopped here, nothing was sent</p>")
        elif q.method not in ("GET", "HEAD"):
            raw = (q.post_data_buffer or b"").decode("utf-8", "replace")
            self.posts.append({"url": q.url.replace(self.base, ""), "body": raw + "\n" + unquote_plus(raw)})
            await asyncio.sleep(0.25)
            if q.is_navigation_request():  # a plain form submit: go where the form's own _redirect field says, like FormSpark
                to = urljoin(self.base, parse_qs(raw).get("_redirect", ["/no-redirect-field"])[0])
                to = re.sub("^" + re.escape(CFG["site"].rstrip("/")) + "(?=/)", self.base, to)  # a full live address: stay on the local copy
                await route.fulfill(status=200, content_type="text/html", body=f"<script>location.replace({json.dumps(to)})</script>")
                return
            headers = {"access-control-allow-origin": "*", "access-control-allow-headers": "*"}
            await route.fulfill(status=self.status, headers=headers, content_type="application/json", body='{"ok": true}')
        else:
            await route.abort()


def why(e):
    """First line of a browser error plus what it was waiting for."""
    lines = [x.strip(" -") for x in re.sub(r"\x1b\[\d+m", "", str(e)).splitlines() if x.strip()]
    wait = next((x[x.index("waiting for"):] for x in lines if "waiting for" in x), "")
    return f"{lines[0]} {wait}".strip() if lines else repr(e)


async def new_page(browser, base, vp):
    w, h = VIEWPORTS[vp]
    ctx = await browser.new_context(viewport={"width": w, "height": h}, is_mobile=vp == "phone", has_touch=vp == "phone",
                                    device_scale_factor=1, reduced_motion="reduce")
    net = Net(base)
    await ctx.route(re.compile("^(?!" + re.escape(base) + "/)"), net)  # local files skip this and load at full speed
    tab = str(len(NETS))
    NETS[tab] = net
    await ctx.set_extra_http_headers({"X-Verify-Tab": tab})
    await ctx.add_init_script(SPY_JS)
    ctx.set_default_timeout(8000)
    page = await ctx.new_page()
    return ctx, page, net


async def check_page(browser, base, url, vp, gate):
    call = CFG.get("call_selector", 'a[href^="tel:"]')
    async with gate:
        ctx, page, net = await new_page(browser, base, vp)
        where, errs = f"{url} ({vp})", []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("response", lambda r: net.missing.append(r.url.replace(base, "")) if r.status >= 400 and url not in r.url[-len(url):] else None)
        try:
            await page.goto(base + url, wait_until="load", timeout=30000)
            top_call = (await page.evaluate(PAGE_JS, call))["call"]
            await page.evaluate(SCROLL_JS)
            r = await page.evaluate(PAGE_JS, call)
            name = (url.strip("/").replace("/", "__") or "home") + f".{vp}.jpg"
            await page.screenshot(path=str(OUT / name), full_page=True, type="jpeg", quality=65)
            if r["pageWide"] > 1 or r["wide"]:
                issue("too-wide", where, f"scrolls sideways {max(r['pageWide'], 0)}px: {'; '.join(r['wide'][:3])}")
            for c in r["cut"][:3]:
                issue("text-cut-off", where, c)
            for c in r["uneven"][:3]:
                issue("button-not-centered", where, c)
            for b in r["broken"][:3]:
                issue("broken-image", where, b)
            for m in set(net.missing):
                issue("missing-file", where, m)
            for e in dict.fromkeys(errs):
                issue("script-error", where, e)
            if net.posts:
                issue("unexpected-post", where, f"page sent data on load: {net.posts[0]['url']}")
            if vp == "phone" and not top_call and url not in CFG.get("utility_pages", []):
                issue("no-call-button", where, "no way to call on the first screen")
        except Exception as e:
            issue("page-failed", where, e)
        finally:
            await ctx.close()


async def check_menu(browser, base):
    m = CFG["menu"]
    for url in m["pages"]:
        ctx, page, _ = await new_page(browser, base, "phone")
        try:
            await page.goto(base + url, wait_until="load")
            await page.click(m["button"], timeout=5000)
            link = page.locator(m["panel"] + " a:visible")
            await link.first.wait_for(timeout=3000)
            n = await link.count()
            if n < m["min_links"]:
                issue("menu", url, f"only {n} links show in the phone menu")
            await page.screenshot(path=str(OUT / f"menu{url.replace('/', '_')}.phone.jpg"), type="jpeg", quality=65)
        except Exception as e:
            issue("menu", url, f"phone menu did not open: {why(e)}")
        finally:
            await ctx.close()


async def check_form(browser, base, f, gate):
    where = f"{f['page']} #{f['id'] or 'form'}"
    sel = f.get("selector") or f"form[id=\"{f['id']}\"]"
    values = f["fill"]
    button = f.get("submit") or f"{sel} button[type=submit]"

    async def reach(page, target):
        """In a form with several steps, tap its next button until the target shows."""
        for _ in range(15 if f.get("next") else 0):
            try:
                return await target.wait_for(state="visible", timeout=700)
            except Exception:
                if not await page.locator(f["next"]).is_visible():
                    return
                await page.click(f["next"])

    async def fresh():
        ctx, page, net = await new_page(browser, base, "phone")
        net.get_endpoint = f["endpoint"] if f.get("method") == "get" else None
        await page.goto(base + f["page"], wait_until="load")
        return ctx, page, net

    async def fill(page):
        for name, v in values.items():
            el = page.locator(f"{sel} [name=\"{name}\"]").first
            if not await el.count():
                raise RuntimeError(f"the form has no field named '{name}'")
            await reach(page, el)
            kind = await el.evaluate("e => e.tagName === 'SELECT' ? 'select' : e.type")
            if kind == "select":
                await el.select_option(index=1)
            elif kind in ("radio", "checkbox"):
                box = f"input[name=\"{name}\"][value=\"{v}\"]"
                await page.locator(f"{sel} label:has({box})").first.click()  # tap the label, like a person does
                if not await page.locator(f"{sel} {box}").is_checked():
                    raise RuntimeError(f"tapping '{v}' under {name} did not select it")
            else:
                await el.fill(v)
        if f.get("photos"):
            shot = await page.screenshot(type="jpeg", quality=80)
            await page.set_input_files(f["photos"]["input"], [{"name": f"test-{n}.jpg", "mimeType": "image/jpeg", "buffer": shot} for n in range(2)])
            await page.wait_for_function("([q, n]) => document.querySelectorAll(q).length === n", arg=[f["photos"]["thumb"], 2], timeout=8000)

    async def submit(page, double=False):
        b = page.locator(button)
        await reach(page, b)
        await (b.dblclick(timeout=8000) if double else b.click(timeout=8000))

    async def case(label, fn):
        async with gate:
            ctx, page, net = await fresh()
            try:
                problem = await fn(page, net)
                if problem:
                    issue("form", where, f"{label}: {problem}")
            except Exception as e:
                issue("form", where, f"{label}: {why(e)}")
            finally:
                await ctx.close()

    async def empty(page, net):
        await reach(page, page.locator(button))
        if not f.get("next") or await page.locator(button).is_visible():  # a multi-step form should stop before its last step
            await submit(page)
        await page.wait_for_timeout(500)
        if net.posts:
            return "an empty form was sent"
        if not await page.locator(f.get("invalid_selector") or f"{sel} :invalid").count():
            return "no field was marked as required"

    async def good(page, net):
        await fill(page)
        await submit(page, double=f.get("method") != "get")  # opening a page twice sends nothing twice
        if f.get("method") == "get":
            await page.wait_for_url(lambda u: u.startswith(f["endpoint"]), timeout=6000)
        elif f.get("redirect"):
            try:
                await page.wait_for_url(base + f["redirect"], timeout=6000)
            except Exception:
                return f"did not reach {f['redirect']}, ended on {page.url.replace(base, '')}"
        else:
            await page.get_by_text(f["success_text"], exact=False).first.wait_for(timeout=6000)
        if len(net.posts) != 1:
            return f"a double tap sent {len(net.posts)} requests (should be 1)"
        p = net.posts[0]
        if p["url"] != f["endpoint"]:
            return f"sent to {p['url']}, expected {f['endpoint']}"
        lost = [k for k, v in values.items() if v and v not in p["body"]]
        lost += [k for k, v in f.get("also_sends", {}).items() if v not in p["body"]]
        if lost:
            return f"these answers did not arrive: {', '.join(lost)}"
        if f.get("photos") and p["body"].count("image/jpeg") < 2:
            return "the photos did not arrive"
        if f.get("lead_event") and f.get("lead_event_here", True):
            await page.wait_for_timeout(300)
            if f["lead_event"] not in json.dumps(await page.evaluate("[window.__leads, window.dataLayer || []]"), default=str):
                return f"the {f['lead_event']} tracking event did not fire"

    async def down(page, net):
        net.status = 500
        await fill(page)
        await submit(page)
        msg = page.get_by_text(f["error_text"], exact=False).first
        await msg.wait_for(timeout=6000)
        if f.get("lead_event") and f["lead_event"] in json.dumps(await page.evaluate("[window.__leads, window.dataLayer || []]"), default=str):
            return "a failed send was counted as a lead"
        if await page.locator(button).is_disabled():
            return "the button stays disabled, so people can't try again"
        k = f.get("keeps", next(iter(values)))
        if await page.locator(f"{sel} [name=\"{k}\"]").first.input_value() != values[k]:
            return "their answers were wiped"

    async def bot(page, net):
        await fill(page)
        await page.eval_on_selector(f"{sel} [name=\"{f['honeypot']}\"]", "e => { e.type === 'checkbox' ? (e.checked = true) : (e.value = 'spam'); }")
        await submit(page)
        await page.wait_for_timeout(700)
        if net.posts:
            return "a bot entry was sent"

    jobs = [case("good submit", good)]
    if f.get("method") != "get":  # a search box may be left empty
        jobs.append(case("empty submit", empty))
    if f.get("error_text"):
        jobs.append(case("server down", down))
    if f.get("honeypot"):
        jobs.append(case("spam trap", bot))
    await asyncio.gather(*jobs)


def browser_job(urls, only, part, parts):
    """One of a few browser processes, each with its own test server."""
    issues.clear(), notes.clear()
    asyncio.run(browser_checks(urls, only, part, parts))
    return issues, notes


async def browser_checks(urls, only, part, parts):
    from playwright.async_api import async_playwright
    srv = Server(("127.0.0.1", 0), partial(Handler, directory=str(DIST)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}"
    gate = asyncio.Semaphore(5)
    views = [(u, vp) for u in urls for vp in VIEWPORTS][part::parts]
    forms = [f for f in CFG["forms"] if not only or f["page"] in only][part::parts]
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch()
            jobs = [check_page(browser, base, u, vp, gate) for u, vp in views] + [check_form(browser, base, f, gate) for f in forms]
            if part == 0:
                jobs.append(check_menu(browser, base))
            await asyncio.gather(*jobs)
            await browser.close()
    finally:
        srv.shutdown()


# ---------- the push gate ----------
SITE_FILES = re.compile(r"^(src|public|api|scripts)/|^(astro\.config\.\w+|vercel\.json|package(-lock)?\.json|tsconfig\.json)$|^\.claude/skills/verify/")
HOOK = """#!/bin/sh
# Installed by .claude/skills/verify/scripts/verify.py --install-hook
script="$(git rev-parse --show-toplevel)/.claude/skills/verify/scripts/verify.py"
if [ ! -f "$script" ]; then
  echo "verify: this branch has no verify skill yet. Merge origin/main into it, then push again." >&2
  exit 1
fi
exec python -I -X utf8 "$script" --push-check
"""


def git(*args):
    return subprocess.run(["git", *args], cwd=REPO, capture_output=True, text=True, encoding="utf-8", errors="replace").stdout


def fingerprint():
    """One hash of every site file as it is on disk, so a push right after a PASS doesn't run it twice."""
    h = hashlib.sha256()
    for f in sorted(set(git("ls-files", "-co", "--exclude-standard").splitlines())):
        if SITE_FILES.match(f) and (REPO / f).is_file():
            h.update(f.encode() + b"\0" + (REPO / f).read_bytes().replace(b"\r\n", b"\n"))
    return h.hexdigest()


def stamp_file():
    return Path(git("rev-parse", "--absolute-git-dir").strip()) / "verify-pass"


def push_check():
    """Called by git before a push, with the refs being pushed on stdin."""
    for line in sys.stdin.read().splitlines():
        _, local, _, remote = line.split()
        if not local.strip("0"):
            continue  # deleting a branch
        base = remote if remote.strip("0") and git("cat-file", "-t", remote).strip() == "commit" else git("merge-base", local, "origin/main").strip()
        changed = git("diff", "--name-only", base, local) if base else git("ls-tree", "-r", "--name-only", local)
        if not any(SITE_FILES.match(f) for f in changed.splitlines()):
            continue
        loose = git("diff", "--name-only", local).splitlines() + git("ls-files", "-o", "--exclude-standard").splitlines()
        loose = sorted({f for f in loose if SITE_FILES.match(f)})
        if loose:
            print("verify: push stopped. These site files differ from the commit being pushed, so a check here could pass while the live site breaks:")
            print("\n".join("  " + f for f in loose[:10]))
            print("Commit them, or stash them, then push again.")
            return 1
        stamp = stamp_file()
        if stamp.is_file() and stamp.read_text() == fingerprint():
            print("verify: already passed for exactly these files.")
            return 0
        print("verify: checking the site before the push (about 30 seconds)...", flush=True)
        code = main([])
        if code:
            print("\nverify: push stopped. Fix the problems above and push again.")
        elif git("diff", "--stat", "--", "sitemap-lastmod.json").strip():
            print("\nverify: push stopped. The build gave changed pages a new date. Commit sitemap-lastmod.json, then push again (it won't re-check).")
            return 1
        return code
    return 0


def install_hook():
    hook = Path(git("rev-parse", "--path-format=absolute", "--git-common-dir").strip()) / "hooks" / "pre-push"
    if hook.is_file() and "verify.py" not in hook.read_text(encoding="utf-8"):
        print(f"There is already a different pre-push hook at {hook}. Add verify to it by hand.")
        return 1
    hook.parent.mkdir(exist_ok=True)
    hook.write_text(HOOK, encoding="utf-8", newline="\n")
    hook.chmod(0o755)
    print(f"Installed {hook}")
    return 0


def split_known():
    new, known, used = [], [], set()
    for i in issues:
        hit = next((n for n, k in enumerate(KNOWN) if k["check"] == i["check"] and re.search(k["page"], i["page"]) and re.search(k["detail"], i["detail"])), None)
        (new if hit is None else known).append(i)
        used.add(hit)
    return new, known, [k for n, k in enumerate(KNOWN) if n not in used]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-build", action="store_true")
    ap.add_argument("--pages", help="comma list, limits the browser part")
    ap.add_argument("--push-check", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--install-hook", action="store_true")
    a = ap.parse_args(argv)
    if a.install_hook:
        return install_hook()
    if a.push_check:
        return push_check()
    t0 = time.time()
    if not a.no_build:
        b = subprocess.run(CFG["build"], shell=True, cwd=REPO, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if b.returncode:
            print("BUILD FAILED\n" + (b.stdout + b.stderr)[-3500:])
            if not (REPO / "node_modules").is_dir():
                print("node_modules is missing here. Run npm ci first.")
            return 1
        for cmd in CFG.get("commands", []):
            c = subprocess.run(cmd, shell=True, cwd=REPO, capture_output=True, text=True, encoding="utf-8", errors="replace")
            if c.returncode:
                issue("command", "-", f"{cmd}: {(c.stdout + c.stderr).strip()[-250:]}")
        for line in b.stdout.splitlines():
            if re.search(r"warn", line, re.I):
                notes.append("Build warning: " + line.strip()[:200])
    if not DIST.is_dir():
        print(f"No build found at {DIST}. Run without --no-build.")
        return 2
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.jp*g"):
        old.unlink()
    pages = html_pages()
    if len(pages) < CFG["min_pages"]:
        issue("build", "-", f"only {len(pages)} pages were built, expected at least {CFG['min_pages']}")
    only = None
    if a.pages:  # no leading slash needed: Git Bash on Windows rewrites "/contact-us" into a file path
        by_name = {u.strip("/") or "home": u for u in pages}
        asked = [p.strip().strip("/") or "home" for p in a.pages.split(",")]
        if set(asked) - set(by_name):
            print(f"Unknown pages: {sorted(set(asked) - set(by_name))}. Write them like: home,contact-us")
            return 2
        only = {by_name[p] for p in asked}
    urls = [u for u in pages if not only or u in only]
    n, parts = len(urls), 3
    with ProcessPoolExecutor(parts + 1) as pool:
        jobs = [pool.submit(static_job, pages)] + [pool.submit(browser_job, urls, only, k, parts) for k in range(parts)]
        for found, said in (j.result() for j in jobs):
            issues.extend(found)
            notes.extend(said)
    new, known, gone = split_known()
    if only:
        gone = []
    dates = subprocess.run(["git", "diff", "--stat", "--", "sitemap-lastmod.json"], cwd=REPO, capture_output=True, text=True).stdout.strip()
    if dates:
        notes.append("sitemap-lastmod.json changed: commit it with the page change.")
    (OUT / "report.json").write_text(json.dumps({"new": new, "known": known, "notes": notes}, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"{'FAIL' if new else 'PASS'}: {len(new)} new, {len(known)} known. {len(pages)} pages read, {n} opened on phone and desktop, {len(CFG['forms'])} forms, {time.time() - t0:.0f}s.")
    for check, rows in sorted(defaultdict(list, {c: [i for i in new if i['check'] == c] for c in {i['check'] for i in new}}).items()):
        print(f"\n{check} ({len(rows)})")
        same = defaultdict(list)
        for i in rows:
            same[i["detail"]].append(i["page"])
        for detail, where in list(same.items())[:12]:
            more = f" (and {len(where) - 1} more pages)" if len(where) > 1 else ""
            print(f"  {where[0]}{more}: {detail}")
        if len(same) > 12:
            print(f"  ...and {len(same) - 12} more in report.json")
    if known:
        print("\nKnown: " + ", ".join(f"{c} x{k}" for c, k in Counter(i["check"] for i in known).items()))
    for k in gone:
        print(f"Known issue no longer happens, remove it from known-issues.json: {k['check']} {k['page']}")
    for x in notes + ["NOT CHECKED: " + x for x in CFG.get("not_checked", [])]:
        print(x)
    print(f"Screenshots and report.json: {OUT}")
    if not new and not only and not a.no_build:
        stamp_file().write_text(fingerprint())
    return 1 if new else 0


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    sys.exit(main())
