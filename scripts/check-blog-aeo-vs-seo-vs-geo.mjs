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
//     "#1 on Maps", Map Pack, guarantees, ranking or AI-citation promises), or any sentence or
//     adjacent pair of sentences that puts RankRGV (or us / our agency) with an AI tool and an
//     endorsement or referral word (recommends, lists, prefers, sends customers to, refers, points,
//     picks, chooses, suggests, names as a top option...);
//   - a price sits next to AEO/GEO/AI answers, AEO/GEO (or "this service"/"it" after it) is called
//     its own / separate / standalone service within one sentence of a price, a separate AEO fee
//     is implied, or a dollar amount is not bound, in its own sentence and without comparison
//     wording, to $600 a month for local SEO or $1,500 one time for a website, as the built
//     /pricing/ page shows them;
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

// Endorsement / referral guard. Two checks, run on every sentence and on every pair of adjacent
// sentences (so "Ask ChatGPT about local SEO. It sends people to us." is caught too):
//   1. co-occurrence: an AI tool, a self reference (RankRGV, us, our agency/team/company...) and an
//      endorsement or referral word (recommends, lists, prefers, sends, refers, points, picks,
//      chooses, suggests, names, top pick, best option...) in the same window;
//   2. ordered "we" forms, where bare "we" is too common for co-occurrence: "RankRGV/we/our agency
//      is|are|gets ... recommended|named|picked|the top choice ... by|in <AI tool>", and
//      "RankRGV is ChatGPT's top pick".
const AI_SRC = String.raw`(?:chatgpt|openai|perplexity|gemini|claude|copilot|bard|grok|llms?|google(?:'s|’s)?\s+ai|ai\s+overviews?|ai\s+mode|ai\s+(?:tools?|assistants?|answers?|search|engines?|chatbots?|models?)|answer\s+engines?)`;
const AI_TOOL = new RegExp(String.raw`\b${AI_SRC}\b`, 'i');
const SELF_OBJ = /\b(rankrgv|us|our\s+(agency|team|company|business|firm|services?|shop))\b/i;
const ENDORSE = /\b(recommend\w*|lists?|listed|listing|prefer\w*|top\s+picks?|picks?|picked|featur\w*|cites?|cited|citing|names?|named|naming|ranks?|ranked|endors\w*|trust\w*|favou?r\w*|go-to|top-rated|choices?|chooses?|choosing|chose|chosen|suggest\w*|mentions?|mentioned|backed|approved|sends?|sending|sent|refers?|referr\w*|points?|pointing|pointed|directs?|directing|directed|steers?|steered|vouch\w*|highlight\w*|best\s+option|top\s+option)\b/i;
const SELF_SRC = String.raw`(?:rankrgv|we|our\s+(?:agency|team|company|business|firm|services?))`;
const ENDORSED_SRC = String.raw`(?:recommended|named|listed|picked|chosen|suggested|featured|cited|referred|preferred|ranked|endorsed|mentioned|top\s+picks?|first\s+choice|top\s+choice|go-to|favou?rite|best\s+option|top\s+option)`;
const ORDERED = [
  new RegExp(String.raw`\b${SELF_SRC}\s+(?:\w+ly\s+)?(?:is|are|was|were|gets?|got|getting|has\s+been|have\s+been|keeps?\s+getting|shows?\s+up\s+as)\b[^.!?]{0,40}?\b${ENDORSED_SRC}\b[^.!?]{0,60}?\b${AI_SRC}\b`, 'i'),
  new RegExp(String.raw`\b${SELF_SRC}\s+(?:is|are|was|were)\s+[^.!?]{0,20}?${AI_SRC}(?:'s|’s)\s+(?:\w+\s+){0,2}(?:pick|choice|recommendation|favou?rite|go-to|suggestion)`, 'i'),
];
const windows = (text) => {
  const ss = sentences(text);
  return ss.flatMap((x, i) => (i + 1 < ss.length ? [x, `${x} ${ss[i + 1]}`] : [x]));
};
for (const [where, text] of scanned) {
  const seen = new Set();
  for (const w of windows(text)) {
    const hit = (AI_TOOL.test(w) && SELF_OBJ.test(w) && ENDORSE.test(w)) || ORDERED.some((re) => re.test(w));
    if (hit && !seen.has(w)) {
      seen.add(w);
      fail(`claims: AI recommendation/referral claim about RankRGV in ${where}: "${w.slice(0, 200)}"`);
    }
  }
}

// No separate AEO price. Per sentence:
//   - a dollar amount may never share a sentence with AEO / GEO / AI answers;
//   - a sentence that describes AEO/GEO/AI answers (or "this service"/"it" right after one) as its
//     own, separate, standalone or add-on service fails next to a price word, and fails when it
//     sits within one sentence of any dollar amount, even if "local SEO" appears as a comparison.
//     A negation right before the word ("no separate AEO price") is the only exception.
const AEO = /\b(aeo|geo|answer\s+engine\s+optimi[sz]ation|generative\s+engine\s+optimi[sz]ation|ai\s+answers?|ai\s+search|ai\s+visibility)\b/i;
const SEPARATE = /\b(separate(ly)?|standalone|stand-alone|add-on|addon|extra|dedicated|own\s+(service|price|fee|package|plan|offer|product)|its\s+own|on\s+its\s+own|by\s+itself|sold\s+(separately|alone|on\s+its\s+own|as))\b/i;
const LOCAL_NEG = /\b(no|not|never|without|isn't|aren't|doesn't|don't|isn’t|aren’t|doesn’t|don’t)\s+(?:\w+\s+){0,3}?(separate(ly)?|standalone|stand-alone|add-on|addon|extra|dedicated|own|sold)\b/i;
const REFERS_BACK = /^\s*(this|that|the)\s+(service|work|package|offer|product)\b|^\s*it\b/i;
const PRICE_WORD = /\b(price[sd]?|pricing|fee|fees|costs?|package|plan|charge[sd]?|rate|retainer)\b/i;
const HAS_PRICE = /\$\s?\d/;
for (const [where, text] of scanned) {
  const ss = sentences(text);
  const aeoish = ss.map((x, i) => AEO.test(x) || (i > 0 && AEO.test(ss[i - 1]) && REFERS_BACK.test(x)));
  const separate = ss.map((x, i) => aeoish[i] && SEPARATE.test(x) && !LOCAL_NEG.test(x));
  ss.forEach((x, i) => {
    if (HAS_PRICE.test(x) && AEO.test(x)) fail(`prices: a price appears next to AEO/GEO/AI answers in ${where}: "${x.slice(0, 160)}"`);
    if (separate[i] && PRICE_WORD.test(x)) fail(`prices: separate AEO/GEO price or fee implied in ${where}: "${x.slice(0, 160)}"`);
    if (HAS_PRICE.test(x) && (separate[i - 1] || separate[i] || separate[i + 1]))
      fail(`prices: a price sits next to AEO/GEO described as its own service in ${where}: "${[ss[i - 1], x, ss[i + 1]].filter(Boolean).join(' ').slice(0, 220)}"`);
  });
}
for (const [where, text] of scanned) {
  for (const [re, label] of BANNED) {
    const m = text.match(re);
    if (m) fail(`claims: ${label} in ${where}: "${text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40)}"`);
  }
}

// Prices: only the two prices the brief allows. Each must be bound to its service inside its own
// sentence ("local SEO plans, which start at $600 a month", "website builds, which start at
// $1,500 one time"), with no comparison wording in that sentence, and each must still appear on
// the built /pricing/ page with the same service and billing period.
const PRICE_RULES = {
  '$600': {
    bind: /\blocal\s+seo(?:\s+plans?)?,?\s+(?:which\s+|that\s+)?(?:starts?|begins?|costs?|runs?|is|are)?\s*(?:at|from)?\s*\$600\s*(?:a\s+month|per\s+month|\/\s*month|\/\s*mo\b|monthly)/i,
    pricing: /Visibility\s*\$600\s*\/\s*month/,
    label: 'local SEO, per month',
  },
  '$1,500': {
    bind: /\bwebsites?(?:\s+builds?)?,?\s+(?:which\s+|that\s+)?(?:starts?|begins?|costs?|runs?|is|are)?\s*(?:at|from)?\s*\$1,500\s*(?:one[\s-]time)/i,
    pricing: /Foundation\s*\$1,500\s*one-time/,
    label: 'website, one time',
  },
};
const COMPARISON = /\b(unlike|compared|comparison|than|instead\s+of|versus|vs\.?|besides|apart\s+from|other\s+than|rather\s+than|whereas|while)\b/i;
const money = (s) => [...s.matchAll(/\$\s?\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/\s/g, ''));
if (!existsSync(pricingFile)) fail(`prices: ${pricingFile} not found, cannot verify prices`);
else {
  const pricingText = norm(parse(readFileSync(pricingFile, 'utf8')).text);
  const allowed = new Set(money(pricingText));
  for (const [amount, rule] of Object.entries(PRICE_RULES))
    if (!rule.pricing.test(pricingText)) fail(`prices: /pricing/ no longer shows ${amount} for ${rule.label}`);
  for (const [where, text] of scanned) {
    for (const sen of sentences(text)) {
      for (const p of money(sen)) {
        const rule = PRICE_RULES[p];
        if (!allowed.has(p)) fail(`prices: ${p} in ${where} is not on /pricing/`);
        if (!rule) { fail(`prices: ${p} in ${where} is not one of the brief's prices (${Object.keys(PRICE_RULES).join(', ')})`); continue; }
        if (!rule.bind.test(sen)) fail(`prices: ${p} in ${where} is not bound to ${rule.label} in its own sentence: "${sen.slice(0, 180)}"`);
        if (COMPARISON.test(sen)) fail(`prices: ${p} in ${where} sits in a comparison sentence: "${sen.slice(0, 180)}"`);
      }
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
console.log(`  prices: ${Object.entries(PRICE_RULES).map(([a, r]) => `${a} = ${r.label}`).join('; ')}, each bound in its own sentence and matching /pricing/; no separate AEO price or AEO-as-own-service wording near a price`);
console.log(`  links out OK (${EXPECTED.linksRequired.join(', ')}); not linked: ${EXPECTED.linksForbidden.join(', ')}; hero ${heroSrc} built`);
console.log(`  inbound from outside /blog/: ${[...inbound].sort().join(', ')}`);
