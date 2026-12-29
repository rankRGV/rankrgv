import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://rankrgv.com',
  integrations: [
    sitemap({
      // Keep noindex pages out of the sitemap — client onboarding hubs live under /start/
      filter: (page) =>
        ![
          'https://rankrgv.com/thank-you/',
          'https://rankrgv.com/es/gracias/',
          'https://rankrgv.com/welcome/',
          'https://rankrgv.com/privacy-policy/',
          'https://rankrgv.com/terms/',
          'https://rankrgv.com/google-ads-tool/',
          'https://rankrgv.com/get-more-calls/',
          'https://rankrgv.com/thank-you/get-more-calls/',
        ].includes(page) &&
        !page.startsWith('https://rankrgv.com/start/') &&
        !page.startsWith('https://rankrgv.com/welcome/') &&
        !page.startsWith('https://rankrgv.com/es/bienvenida/'),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
