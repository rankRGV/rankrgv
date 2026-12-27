// Guards the built /blog/aeo-vs-seo-vs-geo/ post against SEO and claim regressions.
//
//   npm run build && node scripts/check-blog-aeo-vs-seo-vs-geo.mjs [dist-directory]
//
// Default dist directory: dist. The post is read from <dist>/blog/aeo-vs-seo-vs-geo/index.html,
// the live price list from <dist>/pricing/index.html, and every other built page is scanned for
// inbound links. Not wired into package.json; run it by hand. Exits 1 (and lists every failure) if:
//   - the title tag, meta description or H1 is missing or differs from the 2026-12-23 brief;
//   - a JSON-LD block is not valid JSON, the top-level blocks are not exactly Article,
//     BreadcrumbList, WebPage and FAQPage (an extra block, e.g. a Service, fails), a nested @type is
//     outside the allowlist, a required field has the wrong shape (strings, https URLs, ISO dates,
//     author), or a Review / AggregateRating type appears;
//   - the FAQPage schema does not match the visible FAQ (same count, questions, answers, order,
//     none blank), a brief question is gone, or an answer leaves 40 to 60 words;
//   - the body, visible FAQ, FAQ schema, title or meta uses an em dash, a banned claim ("20+ calls",
//     "#1 on Maps", Map Pack, guarantees, ranking or AI-citation promises), or any sentence that
//     names RankRGV with an AI tool and an endorsement word (recommended, lists, preferred, top
//     pick, featured, cited, named...);
//   - a price sits next to AEO/GEO/AI answers, a separate or standalone AEO fee is implied, or a
//     dollar amount is not $600 tied to local SEO per month or $1,500 tied to a one-time website,
//     as the built /pricing/ page shows them;
//   - a brief section 5 link is missing as a same-site link (/ai-answers/, /local-seo/,
//     /blog/google-ai-overviews-local-business-rgv/, /blog/bilingual-seo-rio-grande-valley/,
//     /increase-call-plan/, /pricing/), the unpublished
//     /blog/does-chatgpt-recommend-local-businesses/ is linked, or the hero image is missing;
//   - no page outside /blog/ links to the post, or /ai-answers/ or /local-seo/ stop linking to it.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parse } from 'node-html-parser';

const SITE = 'https://rankrgv.com';
const SLUG = 'aeo-vs-seo-vs-geo';
const PAGE_PATH = `/blog/${SLUG}/`;
const PAGE_URL = `${SITE}${PAGE_PATH}`;
const EXPECTED = {
  title: 'AEO vs SEO vs GEO: What Local Businesses Need to Know | RankRGV',
  description:
    'SEO helps you rank in Google results. AEO and GEO are about being named and cited in AI answers like ChatGPT and Google AI Overviews. A plain comparison for Rio Grande Valley business owners.',
  h1: "AEO vs SEO vs GEO: what's the difference for a local business?",
  author: 'Eddie Urbano',
  types: ['Article', 'BreadcrumbList', 'WebPage', 'FAQPage'],
  forbiddenTypes: ['Review', 'AggregateRating'],
  // Types allowed anywhere inside those four blocks. Anything else (Service, Offer, Product...) fails.
  nestedTypes: ['Person', 'Organization', 'ImageObject', 'WebPage', 'WebSite', 'ListItem', 'Question', 'Answer'],
  // Brief section 3, in order.
  faqQuestions: [
    'What is the difference between SEO, AEO and GEO?',
    'Is AEO replacing SEO?',
    'Is GEO different from AEO?',
    'Does a local business still need SEO if customers use ChatGPT?',
    'How do I get my business named in AI answers?',
    'How much does AEO cost?',
  ],
  faqWords: [40, 60],
  bodyWords: [1400, 1800],
  // Brief section 5 outbound links that apply now, as same-site links (relative or https://rankrgv.com).
  linksRequired: [
    '/ai-answers/',
    '/local-seo/',
    '/blog/google-ai-overviews-local-business-rgv/',
    '/blog/bilingual-seo-rio-grande-valley/',
    '/increase-call-plan/',
    '/pricing/',
  ],
  linksForbidden: ['/blog/does-chatgpt-recommend-local-businesses/'],
  inboundRequired: ['/ai-answers/', '/local-seo/'],
};

// Claim locks (brief section 7 and the honest-proof rule). Each pattern is checked against the
// article body, the title, the meta description and every JSON-LD string.
const BANNED = [
  [/\u2014|&mdash;/, 'em dash'],
  [/\b20\s*\+\s*calls\b|\b\d+\s*\+?\s*calls\s*(a|per|\/)\s*week\b/i, '"20+ calls" style call-volume claim'],
  [/#\s*1\s+on\s+(google\s+)?maps|number\s+one\s+on\s+(google\s+)?maps|top\s+(spot|of)\s+(google\s+)?maps/i, '"#1 on Maps" claim'],
  [/\bmap\s*pack\b|\b3[\s-]?pack\b|\blocal\s+pack\b/i, 'Map Pack claim'],
  [/\bguarantee(s|d)?\b/i, 'guarantee language'],
  [/\b(we|I|RankRGV)\s+(will|can|'ll)\s+(get|make|put)\s+(you|your\s+business)\s+(to\s+)?(rank|ranked|ranking|#\s*1|first|on\s+page|to\s+the\s+top|cited|named|recommended|into)/i, 'ranking or AI-citation promise'],
  [/\bpage\s+(one|1)\s+in\s+\d+/i, '"page one in X days" promise'],
  [/\brankrgv\b[^.!?]{0,80}\b(is|was|gets|got|are)\s+(recommended|named|cited|ranked)\s+(first\s+)?(by|in|on)\s+(chatgpt|perplexity|gemini|claude|google|ai)/i, '"RankRGV is recommended by ChatGPT" style claim'],
  [/\b(chatgpt|perplexity|gemini|claude|google\s+ai|ai\s+overviews?)\s+(recommends|names|cites|ranks)\s+(us|rankrgv)\b/i, '"ChatGPT recommends RankRGV" style claim'],
  [/\brecommended\s+by\s+(chatgpt|perplexity|gemini|google\s+ai|ai)\b/i, '"recommended by ChatGPT" claim'],
];

const dist = resolve(process.argv[2] ?? 'dist');
const file = join(dist, 'blog', SLUG, 'index.html');
const pricingFile = join(dist, 'pricing', 'index.html');
const failures = [];
const fail = (msg) => failures.push(msg);

if (!existsSync(file)) {
  console.error(`check-blog-${SLUG}: ${file} not found. Run npm run build first.`);
  process.exit(1);
}

const root = parse(readFileSync(file, 'utf8'));
const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
const decode = (s) => norm(parse(`<p>${s ?? ''}</p>`).text);
const words = (s) => norm(s).split(' ').filter(Boolean).length;
const internalPath = (href, from = PAGE_PATH) => {
  const url = URL.parse(href ?? '', new URL(from, SITE));
  if (url?.origin !== SITE) return;
  const path = url.pathname.replace(/\/index\.html$/, '/');
  return path.endsWith('/') || path.endsWith('.html') ? path : `${path}/`;
};

// ── Title, meta description, H1 ─────────────────────────────────────────────
const titles = root.querySelectorAll('head title');
const titleText = titles.length === 1 ? norm(titles[0].text) : '';
if (titles.length !== 1) fail(`title: expected 1 <title>, found ${titles.length}`);
else if (titleText !== EXPECTED.title) fail(`title: expected "${EXPECTED.title}", got "${titleText}"`);

const metas = root.querySelectorAll('meta[name="description"]');
const metaText = metas.length === 1 ? decode(metas[0].getAttribute('content')) : '';
if (metas.length !== 1) fail(`meta description: expected 1, found ${metas.length}`);
else if (metaText !== EXPECTED.description) fail(`meta description: expected "${EXPECTED.description}", got "${metaText}"`);

const h1s = root.querySelectorAll('h1');
if (h1s.length !== 1) fail(`h1: expected exactly 1 <h1>, found ${h1s.length}`);
else if (norm(h1s[0].text) !== EXPECTED.h1) fail(`h1: expected "${EXPECTED.h1}", got "${norm(h1s[0].text)}"`);

// ── JSON-LD ─────────────────────────────────────────────────────────────────
const blocks = root.querySelectorAll('script[type="application/ld+json"]');
if (blocks.length === 0) fail('json-ld: no JSON-LD blocks found');

const nodes = [];
blocks.forEach((b, i) => {
  try {
    const data = JSON.parse(b.textContent);
    for (const n of Array.isArray(data) ? data : [data]) nodes.push(n);
  } catch (e) {
    fail(`json-ld: block ${i + 1} is not valid JSON (${e.message})`);
  }
});

const typesOf = (n) => (Array.isArray(n?.['@type']) ? n['@type'] : [n?.['@type']]).filter(Boolean);
const byType = (t) => nodes.filter((n) => typesOf(n).includes(t));

const allTypes = new Set();
const jsonStrings = [];
const walk = (v) => {
  if (typeof v === 'string') return jsonStrings.push(v);
  if (Array.isArray(v)) return v.forEach(walk);
  if (v && typeof v === 'object') {
    typesOf(v).forEach((t) => allTypes.add(t));
    Object.values(v).forEach(walk);
  }
};
nodes.forEach(walk);

for (const n of nodes) {
  if (n?.['@context'] !== 'https://schema.org') fail(`json-ld: ${typesOf(n).join('/') || 'untyped'} block has @context "${n?.['@context']}"`);
}
for (const t of EXPECTED.types) {
  const found = byType(t);
  if (found.length === 0) fail(`json-ld: missing @type ${t}`);
  if (found.length > 1) fail(`json-ld: ${found.length} ${t} blocks, expected 1`);
}
for (const t of EXPECTED.forbiddenTypes) if (allTypes.has(t)) fail(`json-ld: forbidden @type ${t} present`);
// Exactly the four expected top-level blocks: no extra block (e.g. a Service advertising an AEO offer).
if (nodes.length !== EXPECTED.types.length) fail(`json-ld: ${nodes.length} top-level JSON-LD nodes, expected exactly ${EXPECTED.types.length} (${EXPECTED.types.join(', ')})`);
for (const n of nodes) {
  const ts = typesOf(n);
  if (ts.length !== 1 || !EXPECTED.types.includes(ts[0])) fail(`json-ld: unexpected top-level block @type ${JSON.stringify(n?.['@type'])}`);
}
const allowedTypes = new Set([...EXPECTED.types, ...EXPECTED.nestedTypes]);
for (const t of allTypes) if (!allowedTypes.has(t) && !EXPECTED.forbiddenTypes.includes(t)) fail(`json-ld: unexpected @type ${t} inside the page's JSON-LD`);

const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isUrl = (v) => isStr(v) && /^https:\/\/[^\s]+$/.test(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isDate = (v) => isStr(v) && /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/.test(v) && !Number.isNaN(Date.parse(v));
const hasType = (v, t) => isObj(v) && typesOf(v).includes(t);
const shape = (ok, label, want, v) => {
  if (!ok) fail(`json-ld: ${label} must be ${want}, got ${JSON.stringify(v)}`);
  return ok;
};
const str = (obj, label, k) => shape(isStr(obj?.[k]), `${label}.${k}`, 'a nonempty string', obj?.[k]);
const url = (obj, label, k) => shape(isUrl(obj?.[k]), `${label}.${k}`, 'an absolute https URL', obj?.[k]);
const date = (obj, label, k) => shape(isDate(obj?.[k]), `${label}.${k}`, 'an ISO 8601 date', obj?.[k]);
const typed = (obj, label, k, t) => shape(hasType(obj?.[k], t), `${label}.${k}`, `an object with @type ${t}`, obj?.[k]);
const list = (obj, label, k) => shape(Array.isArray(obj?.[k]) && obj[k].length > 0, `${label}.${k}`, 'a nonempty array', obj?.[k]);

for (const node of nodes) {
  const t = node?.['@type'];
  shape(isStr(t) || (Array.isArray(t) && t.length > 0 && t.every(isStr)), 'block @type', 'a nonempty string or array of strings', t);
}

const [article] = byType('Article');
if (article) {
  if (str(article, 'Article', 'headline') && article.headline !== EXPECTED.h1) fail(`json-ld: Article.headline is "${article.headline}", expected the H1`);
  if (str(article, 'Article', 'description') && article.description !== EXPECTED.description) fail('json-ld: Article.description differs from the meta description');
  if (list(article, 'Article', 'image')) article.image.forEach((v, i) => shape(isUrl(v), `Article.image[${i}]`, 'an absolute https URL', v));
  if (typed(article, 'Article', 'author', 'Person')) {
    if (str(article.author, 'Article.author', 'name') && article.author.name !== EXPECTED.author) fail(`json-ld: Article.author.name is "${article.author.name}", expected "${EXPECTED.author}"`);
    url(article.author, 'Article.author', 'url');
  }
  if (typed(article, 'Article', 'publisher', 'Organization')) {
    str(article.publisher, 'Article.publisher', 'name');
    url(article.publisher, 'Article.publisher', 'url');
    if (typed(article.publisher, 'Article.publisher', 'logo', 'ImageObject')) url(article.publisher.logo, 'Article.publisher.logo', 'url');
  }
  const pub = date(article, 'Article', 'datePublished');
  const mod = date(article, 'Article', 'dateModified');
  if (pub && mod && Date.parse(article.dateModified) < Date.parse(article.datePublished)) fail('json-ld: Article.dateModified is before datePublished');
  if (pub && Date.parse(article.datePublished) < Date.parse('2026-12-26')) fail(`json-ld: Article.datePublished ${article.datePublished} is before 2026-12-26`);
  if (typed(article, 'Article', 'mainEntityOfPage', 'WebPage') && article.mainEntityOfPage['@id'] !== PAGE_URL)
    fail(`json-ld: Article.mainEntityOfPage @id is "${article.mainEntityOfPage['@id']}", expected ${PAGE_URL}`);
}

const [webPage] = byType('WebPage');
if (webPage) {
  if (str(webPage, 'WebPage', 'name') && webPage.name !== EXPECTED.h1) fail(`json-ld: WebPage.name is "${webPage.name}", expected the H1`);
  if (str(webPage, 'WebPage', 'description') && webPage.description !== EXPECTED.description) fail('json-ld: WebPage.description differs from the meta description');
  if (url(webPage, 'WebPage', 'url') && webPage.url !== PAGE_URL) fail(`json-ld: WebPage.url is "${webPage.url}", expected ${PAGE_URL}`);
  if (typed(webPage, 'WebPage', 'isPartOf', 'WebSite')) {
    str(webPage.isPartOf, 'WebPage.isPartOf', 'name');
    url(webPage.isPartOf, 'WebPage.isPartOf', 'url');
  }
}

const [crumbs] = byType('BreadcrumbList');
if (crumbs && list(crumbs, 'BreadcrumbList', 'itemListElement')) {
  const items = crumbs.itemListElement;
  if (items.length !== 3) fail(`json-ld: BreadcrumbList has ${items.length} items, expected 3 (Home, Blog, post)`);
  items.forEach((it, i) => {
    const label = `BreadcrumbList.itemListElement[${i}]`;
    if (!shape(hasType(it, 'ListItem'), label, 'an object with @type ListItem', it)) return;
    shape(Number.isInteger(it.position) && it.position === i + 1, `${label}.position`, `the integer ${i + 1}`, it.position);
    str(it, label, 'name');
    url(it, label, 'item');
  });
  const last = items[items.length - 1];
  if (isObj(last) && last.item !== PAGE_URL) fail(`json-ld: last breadcrumb item is "${last.item}", expected ${PAGE_URL}`);
}

// ── FAQPage schema vs the visible FAQ ───────────────────────────────────────
const [faqPage] = byType('FAQPage');
const schemaFaqs = [];
if (faqPage && list(faqPage, 'FAQPage', 'mainEntity')) {
  faqPage.mainEntity.forEach((q, i) => {
    const label = `FAQPage.mainEntity[${i}]`;
    if (!shape(hasType(q, 'Question'), label, 'an object with @type Question', q)) return schemaFaqs.push({ q: '', a: '' });
    str(q, label, 'name');
    if (typed(q, label, 'acceptedAnswer', 'Answer')) str(q.acceptedAnswer, `${label}.acceptedAnswer`, 'text');
    schemaFaqs.push({ q: isStr(q.name) ? norm(q.name) : '', a: isStr(q.acceptedAnswer?.text) ? norm(q.acceptedAnswer.text) : '' });
  });
}

// Visible FAQ: the H2 "Frequently asked questions" in the article body, then each H3 is a
// question and everything up to the next H3, H2 or <hr> is its answer.
const prose = root.querySelector('article .prose');
if (!prose) fail('article: <article> .prose body not found');
const faqHeading = prose?.querySelectorAll('h2').find((h) => norm(h.text) === 'Frequently asked questions');
if (prose && !faqHeading) fail('faq: visible "Frequently asked questions" H2 not found');
const visibleFaqs = [];
for (let el = faqHeading?.nextElementSibling; el && el.tagName !== 'H2' && el.tagName !== 'HR'; el = el.nextElementSibling) {
  if (el.tagName === 'H3') visibleFaqs.push({ q: norm(el.text), a: '' });
  else if (visibleFaqs.length && el.tagName === 'P') {
    const last = visibleFaqs[visibleFaqs.length - 1];
    last.a = norm(`${last.a} ${el.text}`);
  }
}
if (faqHeading && visibleFaqs.length === 0) fail('faq: visible FAQ has no questions');
visibleFaqs.forEach((f, i) => {
  if (!f.q) fail(`faq ${i + 1}: visible question is empty`);
  if (!f.a) fail(`faq ${i + 1}: visible answer is empty`);
  const n = words(f.a);
  if (f.a && (n < EXPECTED.faqWords[0] || n > EXPECTED.faqWords[1])) fail(`faq ${i + 1}: answer is ${n} words, brief asks for ${EXPECTED.faqWords[0]} to ${EXPECTED.faqWords[1]}`);
});
if (visibleFaqs.length !== schemaFaqs.length) fail(`faq: ${visibleFaqs.length} visible questions but ${schemaFaqs.length} in FAQPage schema`);
for (let i = 0; i < Math.min(visibleFaqs.length, schemaFaqs.length); i++) {
  if (visibleFaqs[i].q !== schemaFaqs[i].q) fail(`faq ${i + 1}: question differs\n    visible: "${visibleFaqs[i].q}"\n    schema:  "${schemaFaqs[i].q}"`);
  if (visibleFaqs[i].a !== schemaFaqs[i].a) fail(`faq ${i + 1}: answer differs\n    visible: "${visibleFaqs[i].a}"\n    schema:  "${schemaFaqs[i].a}"`);
}
EXPECTED.faqQuestions.forEach((q, i) => {
  if (visibleFaqs[i]?.q !== q) fail(`faq: brief question ${i + 1} missing or out of order: "${q}"`);
});

// ── Length ──────────────────────────────────────────────────────────────────
const bodyText = norm(prose?.text);
const bodyWords = words(bodyText);
if (prose && (bodyWords < EXPECTED.bodyWords[0] || bodyWords > EXPECTED.bodyWords[1]))
  fail(`length: article body is ${bodyWords} words, brief asks for ${EXPECTED.bodyWords[0]} to ${EXPECTED.bodyWords[1]}`);

// ── Claim locks and banned phrases ──────────────────────────────────────────
const scanned = [
  ['article body', bodyText],
  ['visible FAQ', visibleFaqs.map((f) => `${f.q} ${f.a}`).join(' \n ')],
  ['FAQ schema', schemaFaqs.map((f) => `${f.q} ${f.a}`).join(' \n ')],
  ['title', titleText],
  ['meta description', metaText],
  ['h1', norm(h1s[0]?.text)],
  ['json-ld', jsonStrings.join(' \n ')],
];
const sentences = (text) => text.split(/(?<=[.!?])\s+|\s*\n\s*/).filter((x) => x.trim());
const NEGATION = /\b(no|not|never|isn't|aren't|doesn't|don't|won't|cannot|can't|nobody|none)\b/i;

// Endorsement guard: a sentence that names RankRGV (or "us") together with an AI tool and an
// endorsement word, e.g. "ChatGPT lists RankRGV among its preferred agencies".
const US = /\b(rankrgv|us)\b/i;
const AI_TOOL = /\b(chatgpt|openai|perplexity|gemini|claude|copilot|bard|grok|llms?|google\s+ai|ai\s+overviews?|ai\s+mode|ai\s+(tools?|assistants?|answers?|search|engines?|chatbots?)|answer\s+engines?)\b/i;
const ENDORSE = /\b(recommend\w*|lists?|listed|listing|prefer\w*|top\s+picks?|picks?|picked|featur\w*|cites?|cited|citing|names?|named|naming|ranks?|ranked|endors\w*|trust\w*|favou?rites?|go-to|top-rated|choice|suggest\w*|mentions?|mentioned|backed|approved)\b/i;
for (const [where, text] of scanned) {
  for (const sen of sentences(text)) {
    if (US.test(sen) && AI_TOOL.test(sen) && ENDORSE.test(sen)) fail(`claims: AI recommendation/endorsement claim about RankRGV in ${where}: "${sen.slice(0, 160)}"`);
  }
}

// No separate AEO price: a dollar amount may never share a sentence with AEO / GEO / AI answers,
// and "separate/standalone AEO fee"-style wording is only allowed when negated ("no separate AEO price").
const AEO = /\b(aeo|geo|answer\s+engine\s+optimi[sz]ation|generative\s+engine\s+optimi[sz]ation|ai\s+answers?|ai\s+search|ai\s+visibility)\b/i;
const SEPARATE = /\b(separate|standalone|stand-alone|add-on|addon|extra|dedicated|own)\b/i;
const PRICE_WORD = /\b(price[sd]?|pricing|fee|fees|costs?|package|plan|charge[sd]?|rate|retainer)\b/i;
for (const [where, text] of scanned) {
  for (const sen of sentences(text)) {
    if (/\$\s?\d/.test(sen) && AEO.test(sen)) fail(`prices: a price appears next to AEO/GEO/AI answers in ${where}: "${sen.slice(0, 160)}"`);
    else if (AEO.test(sen) && SEPARATE.test(sen) && PRICE_WORD.test(sen) && !NEGATION.test(sen))
      fail(`prices: separate AEO/GEO price or fee implied in ${where}: "${sen.slice(0, 160)}"`);
  }
}
for (const [where, text] of scanned) {
  for (const [re, label] of BANNED) {
    const m = text.match(re);
    if (m) fail(`claims: ${label} in ${where}: "${text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40)}"`);
  }
}

// Prices: only the two prices the brief allows, each tied to its service and billing period, and
// each confirmed on the built /pricing/ page with that same service and period.
const money = (s) => [...s.matchAll(/\$\s?\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/\s/g, ''));
const PRICE_RULES = {
  '$600': { service: /\blocal\s+seo\b/i, period: /^\s*(a\s+month|per\s+month|\/\s*month|\/\s*mo\b|monthly)/i, pricing: /Visibility\s*\$600\s*\/\s*month/, label: 'local SEO, per month' },
  '$1,500': { service: /\bwebsite/i, period: /^\s*(one[\s-]time)/i, pricing: /Foundation\s*\$1,500\s*one-time/, label: 'website, one time' },
};
if (!existsSync(pricingFile)) fail(`prices: ${pricingFile} not found, cannot verify prices`);
else {
  const pricingText = norm(parse(readFileSync(pricingFile, 'utf8')).text);
  const allowed = new Set(money(pricingText));
  for (const [amount, rule] of Object.entries(PRICE_RULES))
    if (!rule.pricing.test(pricingText)) fail(`prices: /pricing/ no longer shows ${amount} for ${rule.label}`);
  for (const [where, text] of scanned) {
    for (const m of text.matchAll(/\$\s?\d[\d,]*(?:\.\d+)?/g)) {
      const p = m[0].replace(/\s/g, '');
      const rule = PRICE_RULES[p];
      if (!allowed.has(p)) fail(`prices: ${p} in ${where} is not on /pricing/`);
      if (!rule) { fail(`prices: ${p} in ${where} is not one of the brief's prices (${Object.keys(PRICE_RULES).join(', ')})`); continue; }
      const before = text.slice(Math.max(0, m.index - 60), m.index);
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 20);
      if (!rule.service.test(before) || !rule.period.test(after))
        fail(`prices: ${p} in ${where} is not tied to ${rule.label}: "...${before}${m[0]}${after}..."`);
    }
  }
}

// ── Outbound internal links and hero image ──────────────────────────────────
const bodyLinks = new Set((prose?.querySelectorAll('a[href]') ?? []).map((a) => internalPath(a.getAttribute('href'))).filter(Boolean));
for (const l of EXPECTED.linksRequired) if (!bodyLinks.has(l)) fail(`links: article body does not link to ${l}`);
const pageLinks = new Set(root.querySelectorAll('a[href]').map((a) => internalPath(a.getAttribute('href'))).filter(Boolean));
for (const l of EXPECTED.linksForbidden) if (pageLinks.has(l)) fail(`links: page links to ${l}, which is not live`);

const heroSrc = root.querySelector('article img')?.getAttribute('src');
if (!heroSrc) fail('image: no hero image in the article');
else if (!existsSync(join(dist, heroSrc.replace(/^\//, '')))) fail(`image: hero image ${heroSrc} is not in the build`);

// ── Inbound links from outside /blog/ ───────────────────────────────────────
const inbound = new Set();
for (const f of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!f.isFile() || !f.name.endsWith('.html')) continue;
  const from = internalPath(`/${relative(dist, join(f.parentPath, f.name)).replaceAll('\\', '/')}`, '/');
  if (!from || from.startsWith('/blog/')) continue;
  const page = parse(readFileSync(join(f.parentPath, f.name), 'utf8'));
  if (page.querySelector('meta[http-equiv="refresh" i]')) continue;
  const linked = page.querySelectorAll('a[href]').some((a) => {
    if (a.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('nofollow')) return false;
    return internalPath(a.getAttribute('href'), from) === PAGE_PATH;
  });
  if (linked) inbound.add(from);
}
if (inbound.size === 0) fail(`inlinks: no page outside /blog/ links to ${PAGE_PATH}`);
for (const p of EXPECTED.inboundRequired) if (!inbound.has(p)) fail(`inlinks: ${p} does not link to ${PAGE_PATH}`);

// ── Report ──────────────────────────────────────────────────────────────────
if (failures.length) {
  console.error(`check-blog-${SLUG}: FAIL (${failures.length}) in ${file}`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`check-blog-${SLUG}: PASS ${file}`);
console.log('  title, meta description, h1 match the brief');
console.log(`  ${blocks.length} JSON-LD blocks parse: exactly ${nodes.map((x) => typesOf(x).join('/')).join(', ')}; nested types ${[...allTypes].filter((t) => !EXPECTED.types.includes(t)).sort().join(', ')} all allowed; field shapes OK; no Review/AggregateRating`);
console.log(`  Article: headline=H1, author=${article?.author?.name} (${article?.author?.url}), datePublished=${article?.datePublished}`);
console.log(`  FAQPage matches the visible FAQ: ${visibleFaqs.length} questions, same text and order; answers ${visibleFaqs.map((f) => words(f.a)).join('/')} words`);
console.log(`  article body ${bodyWords} words; no em dash, banned claims or AI endorsement claims in body, visible FAQ, FAQ schema, title or meta`);
console.log(`  prices: ${Object.entries(PRICE_RULES).map(([a, r]) => `${a} = ${r.label}`).join('; ')}, matching /pricing/; no separate AEO price`);
console.log(`  links out OK (${EXPECTED.linksRequired.join(', ')}); not linked: ${EXPECTED.linksForbidden.join(', ')}; hero ${heroSrc} built`);
console.log(`  inbound from outside /blog/: ${[...inbound].sort().join(', ')}`);
