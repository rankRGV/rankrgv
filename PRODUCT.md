# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**First: owners of home services businesses in the Rio Grande Valley.** Roofing, AC, auto body, building and similar trades. Most of their work comes from word of mouth. They are busy, often on a phone, and have usually tried to do their own Google listing or paid an agency that went quiet. The thought that brings them here, in Eddie's words for them: "Why do they show up if they suck, and I'm better than them and I don't show up?"

Their job on this site: find out where they stand on Google, what it costs to fix, and whether Eddie can be trusted with it.

**Second: other local businesses in the Valley**, such as realtors, clinics, studios and shops. Selected website, ads and automation projects also come from wider markets.

Many visitors prefer Spanish. The main pages have Spanish versions under `/es/`.

## Product Purpose

RankRGV sells web design, local SEO, Google Business Profile work, ads management and business automation to local businesses. The site turns a visitor into one of two things: a free Google listing check, or a call or message to Eddie.

Success is a real inquiry that becomes a client. Rankings, impressions and call taps are not counted as wins.

## Positioning

- You work directly with Eddie Urbano, the founder, not an account manager.
- Based in McAllen, with the Rio Grande Valley as the main focus.
- Prices and plan contents are published before the first call. The one-word reputation to protect is **transparent**.
- Website, Google Maps and AI search are treated as one system, not three separate services.

## Operating Context

- The free listing check runs on a separate site, `grader.rankrgv.com` (Business Grader). It is an automated snapshot, not a personal audit. Keep the two clearly apart.
- Contact forms post to FormSpark and finish on `/thank-you/`.
- RankRGV is a service area business. There is no storefront address to show.
- Six city hubs: McAllen, Edinburg, Mission, Pharr, Brownsville, Harlingen.

## Capabilities and Constraints

- Prices live in `src/pages/pricing.astro` and `src/pages/es/precios.astro`. Copy them from there and keep every page in agreement. Sales tax is added on top of every listed price, and the page must say so.
- New clients are month to month with no long term contract.
- The button for the free tool always says "Check my Google listing" or "Revisar mi perfil de Google".
- No promised Google position, ranking date or number of calls. The only results guarantee is the published 90 day calls guarantee on the Increase Call Plan, for listings open a year or more.
- PageSpeed 99+ is a goal, never a promise.
- Contact response is "same business day".
- No new city plus service pages without real local proof.

**Undecided or inconsistent today:**
- City pages say "RGV only" and "Our Only Market". The homepage FAQ says selected projects from wider markets are accepted.
- Spanish pages mix tú and usted. The standing rule is usted.

## Brand Commitments

- Name: RankRGV. Founder shown by name and photo: Eddie Urbano.
- Voice: "Clear, not clever." Plain words, short sentences, real numbers. Spanish uses usted and stays warm and low pressure.
- No em dashes, no AI sounding filler, no motivational lines.
- Logo: `src/assets/RankRGV_compact_logo.png`.

## Evidence on Hand

- Four real Google reviews, all 5 stars, copied word for word in `src/data/reviews.ts` (last checked 2026-10-17). The count shown on the site must match Google.
- A real listing check for Cool Aid Air Conditioning, score 92 (scoring version 2026.12.1), scanned 2026-12-29: `public/images/grader-report-cool-aid-2026-12.webp`. The older 98 came from an easier scoring method, so do not use it. Scan again if the scoring changes.
- Approved client logos in `public/images/clients/`: Edel Roofing, Cool Aid, Collision Masters, VaultX, Luxoria Realty, Tekton Home Solutions.
- Founder photo: `src/assets/eddie-urbano.png`.

**Not on hand, so never invent it:** case studies, client result numbers, before and after rankings, awards, team size, or more reviews. A client result needs that client's approval and a source. Example mockups must be labeled as examples.

## Product Principles

1. **Show it before they ask.** Price, plan contents, tax, contract terms and who does the work are visible without a call.
2. **Proof must be real and named.** Leave a gap before filling it with a claim we can't source.
3. **One next step.** Each page leads to the listing check or to Eddie, and says which is which.
4. **Respect a busy owner on a phone.** The answer comes first and the detail follows.
5. **Spanish is a full version.** It has the same facts and the same care as the English.

## Accessibility & Inclusion

No formal standard has been chosen. Existing commitments in the code: visible keyboard focus, reduced motion support, content readable without scripts, and 44px tap targets for the mobile header buttons.
