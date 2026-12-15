// After the site build: node scripts/check-blog-inlinks.mjs [dist-directory]
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';

const dist = resolve(process.argv[2] ?? fileURLToPath(new URL('../dist/', import.meta.url)));
const site = 'https://rankrgv.com';
const brownsvilleAlias = '/service-areas/brownsville/local-seo/';
const pages = new Map();
const sitemapPaths = new Set();

function internalPath(href, from = '/') {
  const url = URL.parse(href, new URL(from, site));
  if (url?.origin !== site) return;
  const path = url.pathname.replace(/\/index\.html$/, '/');
  return path.endsWith('/') || path.endsWith('.html') ? path : `${path}/`;
}

for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = join(file.parentPath, file.name);

  if (file.parentPath === dist && /^sitemap-\d+\.xml$/.test(file.name)) {
    const xml = readFileSync(path, 'utf8');
    for (const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const route = internalPath(match[1]);
      if (route) sitemapPaths.add(route);
    }
  } else if (file.name.endsWith('.html')) {
    const relativePath = relative(dist, path).replaceAll('\\', '/');
    pages.set(internalPath(`/${relativePath}`), parse(readFileSync(path, 'utf8')));
  }
}

const blogPaths = [...sitemapPaths].filter(path => path.startsWith('/blog/') && path !== '/blog/');
if (!blogPaths.length) throw new Error('No blog posts found in built sitemap XML. Run the site build first.');

const inlinks = new Map(blogPaths.map(path => [path, new Set()]));
const errors = [];

for (const [from, page] of pages) {
  if (page.querySelector('meta[http-equiv="refresh" i]')) continue;

  for (const anchor of page.querySelectorAll('a[href]')) {
    const rel = anchor.getAttribute('rel')?.toLowerCase().split(/\s+/);
    if (rel?.includes('nofollow')) continue;
    const to = internalPath(anchor.getAttribute('href'), from);
    if (to !== from) inlinks.get(to)?.add(from);
  }

  const canonicalHref = page.querySelector('link[rel="canonical"]')?.getAttribute('href');
  const canonical = canonicalHref && internalPath(canonicalHref, from);
  if (canonical && from !== canonical && /^\/service-areas\/[^/]+\/$/.test(canonical)) {
    const main = page.querySelector('main')?.innerHTML;
    if (main && main === pages.get(canonical)?.querySelector('main')?.innerHTML) {
      errors.push(`Duplicate city hub body: ${from} canonicalizes to ${canonical}`);
    }
  }
}

for (const [path, sources] of inlinks) {
  if (!pages.has(path)) errors.push(`Sitemap blog URL has no built HTML: ${path}`);
  if (!sources.size) errors.push(`Orphaned sitemap blog URL: ${path} (0 linking pages)`);
}
if (pages.has(brownsvilleAlias)) errors.push(`Retired Brownsville alias has built HTML: ${brownsvilleAlias}`);
if (sitemapPaths.has(brownsvilleAlias)) errors.push(`Retired Brownsville alias is in the sitemap: ${brownsvilleAlias}`);

if (errors.length) {
  for (const error of errors) console.error(error);
  process.exitCode = 1;
} else {
  const minimum = Math.min(...[...inlinks.values()].map(sources => sources.size));
  console.log(`Inlinks OK: ${blogPaths.length} sitemap blog posts, minimum ${minimum} distinct linking pages.`);
  console.log('City hubs OK: no duplicate canonical bodies and no Brownsville alias HTML or sitemap entry.');
}
