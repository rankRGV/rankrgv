import { getCollection } from 'astro:content';

export function getPublishedPosts() {
  const now = new Date();
  return getCollection('blog', ({ data }) => !data.draft && data.pubDate <= now);
}

// Curated by hand. A new post needs an editorial link outside /blog/ or the inlink check fails.
export const guides = {
  agency: { slug: 'how-to-choose-seo-agency-rgv', label: 'What to ask before hiring a local SEO agency' },
  keywords: { slug: 'rgv-local-seo-keyword-opportunity', label: 'Finding local search opportunities in the Valley' },
  hvac: { slug: 'hvac-contractor-seo-rio-grande-valley', label: 'A local search guide for HVAC contractors' },
  maps: { slug: 'how-long-to-rank-google-maps', label: 'What to expect as you build visibility on Google Maps' },
  homeServices: { slug: 'local-seo-home-services-rgv', label: 'Local search basics for home service businesses' },
  bilingual: { slug: 'bilingual-seo-rio-grande-valley', label: 'How customers search in English and Spanish' },
  aiOverviews: { slug: 'google-ai-overviews-local-business-rgv', label: 'What Google AI Overviews mean for local businesses' },
  profileMistakes: { slug: 'google-business-profile-mistakes-rgv', label: 'Common Google Business Profile mistakes' },
  profileSuspended: { slug: 'google-business-profile-suspended-reinstatement', label: 'What to do if Google suspends your profile' },
  profileChecklist: { slug: 'how-to-optimize-google-business-profile', label: 'A checklist for improving your Google Business Profile' },
  mapsWithoutSite: { slug: 'rank-google-maps-without-website', label: 'Using Google Maps when you don’t have a website' },
};

export type BlogGuide = keyof typeof guides;

export const regionalGuides: BlogGuide[] = ['agency', 'keywords', 'hvac', 'maps', 'homeServices'];

export const relatedGuides: Partial<Record<string, BlogGuide[]>> = {
  'bilingual-seo-rio-grande-valley': ['agency', 'keywords'],
  'google-business-profile-mistakes-rgv': ['hvac', 'homeServices'],
  'verify-google-business-profile-2026': ['maps'],
};
