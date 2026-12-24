// Guards the built /ai-answers/ page against SEO regressions.
//
//   npm run build && node scripts/check-ai-answers.mjs [path/to/index.html]
//
// Default path: dist/ai-answers/index.html. Exits 1 (and lists every failure) if:
//   - the title, meta description or H1 is missing or differs from the 2026-11-30 brief;
//   - a JSON-LD block is not valid JSON, an expected @type is missing, a required field
//     is missing, or a Review / AggregateRating type appears (the brief forbids them);
//   - the FAQPage schema no longer matches the visible FAQ (same count, same questions
//     and answers, same order), or a required FAQ question from the brief is gone.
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

const need = (obj, label, keys) => {
  for (const k of keys) {
    const v = obj?.[k];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0))
      fail(`json-ld: ${label} is missing required field "${k}"`);
  }
};

const [service] = byType('Service');
if (service) {
  need(service, 'Service', ['name', 'description', 'provider', 'areaServed', 'url']);
  need(service.provider, 'Service.provider', ['@type', 'name', 'url']);
  if (service.url && service.url !== PAGE_URL) fail(`json-ld: Service.url is "${service.url}", expected ${PAGE_URL}`);
}

const [webPage] = byType('WebPage');
if (webPage) {
  need(webPage, 'WebPage', ['name', 'description', 'url']);
  if (webPage.url && webPage.url !== PAGE_URL) fail(`json-ld: WebPage.url is "${webPage.url}", expected ${PAGE_URL}`);
  if (webPage.name && webPage.name !== EXPECTED.title) fail(`json-ld: WebPage.name is "${webPage.name}", expected the title`);
  if (webPage.description && webPage.description !== EXPECTED.description) fail('json-ld: WebPage.description differs from the meta description');
}

const [crumbs] = byType('BreadcrumbList');
if (crumbs) {
  need(crumbs, 'BreadcrumbList', ['itemListElement']);
  const items = crumbs.itemListElement ?? [];
  items.forEach((it, i) => {
    need(it, `BreadcrumbList item ${i + 1}`, ['@type', 'position', 'name', 'item']);
    if (it.position !== i + 1) fail(`json-ld: BreadcrumbList item ${i + 1} has position ${it.position}`);
  });
  const last = items[items.length - 1];
  if (last && last.item !== PAGE_URL) fail(`json-ld: last breadcrumb item is "${last.item}", expected ${PAGE_URL}`);
}

// ── FAQPage schema vs the visible FAQ ───────────────────────────────────────
const [faqPage] = byType('FAQPage');
const schemaFaqs = (faqPage?.mainEntity ?? []).map((q, i) => {
  if (!typesOf(q).includes('Question')) fail(`faq schema: entry ${i + 1} is not a Question`);
  if (!typesOf(q.acceptedAnswer).includes('Answer')) fail(`faq schema: entry ${i + 1} has no Answer`);
  return { q: norm(q.name), a: norm(q.acceptedAnswer?.text) };
});
if (faqPage && schemaFaqs.length === 0) fail('faq schema: FAQPage has no mainEntity questions');

const faqSection = root.querySelector('section[aria-label="Frequently asked questions"]');
if (!faqSection) fail('faq: visible FAQ section not found');
const visibleFaqs = (faqSection?.querySelectorAll('details') ?? []).map((d) => ({
  q: norm(d.querySelector('summary')?.text),
  a: norm(d.querySelector('summary + div')?.text),
}));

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
