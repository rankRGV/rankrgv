import { getCollection } from 'astro:content';

export function getPublishedPosts() {
  const now = new Date();
  return getCollection('blog', ({ data }) => !data.draft && data.pubDate <= now);
}

export const guides = {
  agency: { slug: 'how-to-choose-seo-agency-rgv', label: 'What to ask before hiring a local SEO agency' },
  keywords: { slug: 'rgv-local-seo-keyword-opportunity', label: 'Finding local search opportunities in the Valley' },
  hvac: { slug: 'hvac-contractor-seo-rio-grande-valley', label: 'A local search guide for HVAC contractors' },
  maps: { slug: 'how-long-to-rank-google-maps', label: 'What to expect as you build visibility on Google Maps' },
  homeServices: { slug: 'local-seo-home-services-rgv', label: 'Local search basics for home service businesses' },
};

export type BlogGuide = keyof typeof guides;

export const regionalGuides: BlogGuide[] = ['agency', 'keywords', 'hvac', 'maps', 'homeServices'];

export const relatedGuides: Partial<Record<string, BlogGuide[]>> = {
  'bilingual-seo-rio-grande-valley': ['agency', 'keywords'],
  'google-business-profile-mistakes-rgv': ['hvac', 'homeServices'],
  'verify-google-business-profile-2026': ['maps'],
};
