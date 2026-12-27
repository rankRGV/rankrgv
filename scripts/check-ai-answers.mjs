// Guards the built /ai-answers/ page against SEO regressions.
//
//   npm run build && node scripts/check-ai-answers.mjs [path/to/index.html]
//
// Default path: dist/ai-answers/index.html. Exits 1 (and lists every failure) if:
//   - the title, meta description or H1 is missing or differs from the 2026-11-30 brief;
//   - a JSON-LD block is not valid JSON, an expected @type is missing, a required field
//     is missing or has the wrong shape (e.g. areaServed: false, blank acceptedAnswer.text)
//     or a Review / AggregateRating type appears (the brief forbids them);
//   - the FAQPage schema no longer matches the visible FAQ (same count, same questions
//     and answers, same order, none blank), or a required FAQ question from the brief is gone.
import { readFileSync, existsSync } from 'node:fs';
import { parse } from 'node-html-parser';

const SITE = 'https://rankrgv.com';
const PAGE_URL = `${SITE}/ai-answers/`;
const EXPECTED = {
  title: 'Get Recommended in AI Answers | RankRGV',
  description:
    'ChatGPT, Google AI, and other assistants already name local businesses. Here is how they pick, what AEO and GEO mean, and how our local SEO and website work support that.',
  h1: 'Get your RGV business named in AI answers',
  types: ['Service', 'WebPage', 'FAQPage', 'BreadcrumbList'],
  forbiddenTypes: ['Review', 'AggregateRating'],
  // Brief section 3 (six questions) plus the cost question from the 12/23 gap backlog, item 4.
  faqQuestions: [
    'Do ChatGPT and Google AI recommend local businesses?',
    'What is answer engine optimization?',
    'What is generative engine optimization, and is it different?',
    'How do I get my McAllen business recommended by AI?',
    'Can I pay ChatGPT to recommend me?',
    'Is this a separate RankRGV package?',
    'How much does answer engine optimization cost?',
  ],
};

const file = process.argv[2] ?? 'dist/ai-answers/index.html';
const failures = [];
const fail = (msg) => failures.push(msg);

if (!existsSync(file)) {
  console.error(`check-ai-answers: ${file} not found. Run npm run build first.`);
  process.exit(1);
}

const root = parse(readFileSync(file, 'utf8'));
// Same normalization on both sides: decode entities (node-html-parser's .text does),
// collapse whitespace, trim.
const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
const decode = (s) => norm(parse(`<p>${s ?? ''}</p>`).text);

// ── Title, meta description, H1 ─────────────────────────────────────────────
const titles = root.querySelectorAll('head title');
if (titles.length !== 1) fail(`title: expected 1 <title>, found ${titles.length}`);
else if (norm(titles[0].text) !== EXPECTED.title)
  fail(`title: expected "${EXPECTED.title}", got "${norm(titles[0].text)}"`);

const metas = root.querySelectorAll('meta[name="description"]');
if (metas.length !== 1) fail(`meta description: expected 1, found ${metas.length}`);
else if (decode(metas[0].getAttribute('content')) !== EXPECTED.description)
  fail(`meta description: expected "${EXPECTED.description}", got "${decode(metas[0].getAttribute('content'))}"`);

const h1s = root.querySelectorAll('h1');
if (h1s.length !== 1) fail(`h1: expected exactly 1 <h1>, found ${h1s.length}`);
else if (norm(h1s[0].text) !== EXPECTED.h1)
  fail(`h1: expected "${EXPECTED.h1}", got "${norm(h1s[0].text)}"`);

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

// Walk every nested object so a Review hidden inside another node is caught too.
const allTypes = new Set();
const walk = (v) => {
  if (Array.isArray(v)) return v.forEach(walk);
  if (v && typeof v === 'object') {
    typesOf(v).forEach((t) => allTypes.add(t));
    Object.values(v).forEach(walk);
  }
};
nodes.forEach(walk);

for (const n of nodes) {
  if (n['@context'] !== 'https://schema.org') fail(`json-ld: ${typesOf(n).join('/') || 'untyped'} block has @context "${n['@context']}"`);
}
for (const t of EXPECTED.types) {
  const found = byType(t);
  if (found.length === 0) fail(`json-ld: missing @type ${t}`);
  if (found.length > 1) fail(`json-ld: ${found.length} ${t} blocks, expected 1`);
}
for (const t of EXPECTED.forbiddenTypes) if (allTypes.has(t)) fail(`json-ld: forbidden @type ${t} present`);

// Shape checks, not just presence: each required field must be the right kind of value
// (nonempty string, absolute https URL, typed object, nonempty array), so a value like
// areaServed: false or a missing acceptedAnswer.text fails.
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isUrl = (v) => isStr(v) && /^https:\/\/[^\s]+$/.test(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const hasType = (v, t) => isObj(v) && typesOf(v).includes(t);
const shape = (ok, label, want, v) => {
  if (!ok) fail(`json-ld: ${label} must be ${want}, got ${JSON.stringify(v)}`);
  return ok;
};
const str = (obj, label, k) => shape(isStr(obj?.[k]), `${label}.${k}`, 'a nonempty string', obj?.[k]);
const url = (obj, label, k) => shape(isUrl(obj?.[k]), `${label}.${k}`, 'an absolute https URL', obj?.[k]);
const typed = (obj, label, k, t) => shape(hasType(obj?.[k], t), `${label}.${k}`, `an object with @type ${t}`, obj?.[k]);
const list = (obj, label, k) => shape(Array.isArray(obj?.[k]) && obj[k].length > 0, `${label}.${k}`, 'a nonempty array', obj?.[k]);

for (const node of nodes) {
  const t = node?.['@type'];
  const ok = isStr(t) || (Array.isArray(t) && t.length > 0 && t.every(isStr));
  shape(ok, 'block @type', 'a nonempty string or array of strings', t);
}

const [service] = byType('Service');
if (service) {
  str(service, 'Service', 'name');
  str(service, 'Service', 'description');
  if (typed(service, 'Service', 'provider', 'Organization')) {
    str(service.provider, 'Service.provider', 'name');
    url(service.provider, 'Service.provider', 'url');
  }
  const area = service.areaServed;
  const places = Array.isArray(area) ? area : [area];
  if (shape((isObj(area) || (Array.isArray(area) && area.length > 0)), 'Service.areaServed', 'a place object or a nonempty array of them', area)) {
    places.forEach((p, i) => {
      if (shape(isObj(p) && isStr(p['@type']), `Service.areaServed[${i}]`, 'an object with a string @type', p)) str(p, `Service.areaServed[${i}]`, 'name');
    });
  }
  if (url(service, 'Service', 'url') && service.url !== PAGE_URL) fail(`json-ld: Service.url is "${service.url}", expected ${PAGE_URL}`);
}

const [webPage] = byType('WebPage');
if (webPage) {
  if (str(webPage, 'WebPage', 'name') && webPage.name !== EXPECTED.title) fail(`json-ld: WebPage.name is "${webPage.name}", expected the title`);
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
// Every question and answer must be nonempty on both sides before they are compared,
// so a blank schema answer cannot "match" a blank visible answer.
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

const faqSection = root.querySelector('section[aria-label="Frequently asked questions"]');
if (!faqSection) fail('faq: visible FAQ section not found');
const visibleFaqs = (faqSection?.querySelectorAll('details') ?? []).map((d) => ({
  q: norm(d.querySelector('summary')?.text),
  a: norm(d.querySelector('summary + div')?.text),
}));
if (faqSection && visibleFaqs.length === 0) fail('faq: visible FAQ section has no questions');
visibleFaqs.forEach((f, i) => {
  if (!f.q) fail(`faq ${i + 1}: visible question is empty`);
  if (!f.a) fail(`faq ${i + 1}: visible answer is empty`);
});

if (visibleFaqs.length !== schemaFaqs.length)
  fail(`faq: ${visibleFaqs.length} visible questions but ${schemaFaqs.length} in FAQPage schema`);
const n = Math.min(visibleFaqs.length, schemaFaqs.length);
for (let i = 0; i < n; i++) {
  if (visibleFaqs[i].q !== schemaFaqs[i].q)
    fail(`faq ${i + 1}: question differs\n    visible: "${visibleFaqs[i].q}"\n    schema:  "${schemaFaqs[i].q}"`);
  if (visibleFaqs[i].a !== schemaFaqs[i].a)
    fail(`faq ${i + 1}: answer differs\n    visible: "${visibleFaqs[i].a}"\n    schema:  "${schemaFaqs[i].a}"`);
}
for (const q of EXPECTED.faqQuestions) {
  if (!visibleFaqs.some((f) => f.q === q)) fail(`faq: required question missing from the page: "${q}"`);
}

// ── Report ──────────────────────────────────────────────────────────────────
if (failures.length) {
  console.error(`check-ai-answers: FAIL (${failures.length}) in ${file}`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`check-ai-answers: PASS ${file}`);
console.log(`  title, meta description, h1 match the brief`);
console.log(`  ${blocks.length} JSON-LD blocks parse: ${nodes.map((x) => typesOf(x).join('/')).join(', ')}`);
console.log(`  FAQPage matches the visible FAQ: ${visibleFaqs.length} questions, same text and order`);
