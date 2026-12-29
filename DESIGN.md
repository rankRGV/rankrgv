---
name: RankRGV
description: Blue and navy on cool off-white. Prices, plans and proof shown plainly.
colors:
  rank-blue: "#1d4ed8"
  rank-blue-deep: "#1e3a8a"
  rank-blue-light: "#3b82f6"
  sky-link: "#93c5fd"
  night-navy: "#0f172a"
  hero-navy: "#0b1224"
  page: "#fbfcfe"
  surface: "#f3f5fa"
  card: "#ffffff"
  slate-text: "#64748b"
  border: "#e2e8f0"
  star-gold: "#fbbf24"
typography:
  display:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "clamp(2.35rem, 5.6vw, 4.1rem)"
    fontWeight: 800
    lineHeight: 1.04
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 1.11
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.55
  body:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
rounded:
  lg: "8px"
  field: "10px"
  xl: "12px"
  2xl: "16px"
  hero-card: "18px"
  3xl: "24px"
  full: "9999px"
spacing:
  gutter: "16px"
  gutter-lg: "32px"
  card-gap: "20px"
  card: "24px"
  card-lg: "36px"
  section: "80px"
components:
  button-primary:
    backgroundColor: "{colors.rank-blue}"
    textColor: "{colors.card}"
    rounded: "{rounded.lg}"
    padding: "12px 28px"
  button-primary-hover:
    backgroundColor: "{colors.rank-blue-deep}"
  button-outline:
    textColor: "{colors.rank-blue}"
    rounded: "{rounded.lg}"
    padding: "12px 28px"
  button-outline-hover:
    backgroundColor: "{colors.rank-blue}"
    textColor: "{colors.card}"
  button-on-dark:
    textColor: "{colors.card}"
    rounded: "{rounded.lg}"
    padding: "12px 28px"
  input-hero:
    backgroundColor: "{colors.card}"
    textColor: "{colors.night-navy}"
    rounded: "{rounded.field}"
    height: "50px"
    padding: "0 14px"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.2xl}"
    padding: "24px"
  chip-on-dark:
    textColor: "{colors.card}"
    rounded: "{rounded.full}"
    height: "32px"
    padding: "0 12px"
---

# Design System: RankRGV

## Overview

**Creative North Star: "The Open Book"**

RankRGV shows its prices, plan contents and real listing reports in plain view. The design works like an open ledger on a counter: clean ground, strong headings, facts lined up where an owner can check them. Nothing important hides behind a hover, a carousel or a call.

The look is calm and direct. Navy opens the page, cool off-white carries the facts, and one blue marks what to press. Real things do the persuading: a named client's report, a word for word review, Eddie's face and phone number.

The homepage is the reference page. Older pages still carry an earlier style, listed under Known Drift, and should move toward the homepage when they are next touched.

**Key Characteristics:**
- Blue and navy only, on cool off-white.
- One typeface, with weight and size doing the work.
- White cards with a thin border, mostly flat.
- Real reports, reviews and people instead of stock art.
- Short motion that never hides content.

## Colors

A one-hue palette: a strong working blue, deep navy, and slightly blue neutrals.

### Primary
- **Rank Blue** (#1d4ed8): buttons, links, checkmarks on light backgrounds, focus borders and the thin bar above the header.
- **Deep Rank Blue** (#1e3a8a): hover and pressed state for Rank Blue.
- **Light Rank Blue** (#3b82f6): the keyboard focus ring, and button hover on navy.
- **Sky Link** (#93c5fd): links and chip hover on navy, where Rank Blue is too dark to read.

### Neutral
- **Night Navy** (#0f172a): main text, header, closing section and mobile bar.
- **Hero Navy** (#0b1224): homepage hero only, under the blue glow.
- **Page** (#fbfcfe): default background. A touch of blue, not pure white.
- **Surface** (#f3f5fa): alternating sections.
- **Card** (#ffffff): cards sitting on Page or Surface.
- **Slate Text** (#64748b): supporting text on light backgrounds.
- **Border** (#e2e8f0): card edges, inputs and dividers.

### Reserved
- **Star Gold** (#fbbf24): Google review stars.

### Named Rules
**The One Blue Rule.** Blue means "you can act on this" or "this is confirmed". It is never decoration.

**The Stars Only Rule.** Gold belongs to review stars and nothing else. No gold headlines, stats, checkmarks or buttons.

## Typography

**Display, Body and Label Font:** Inter Variable, falling back to Inter and the system font. One family at 400, 500, 600, 700 and 800.

Plain and sturdy. Character comes from heavy, tight headlines against relaxed body text.

### Hierarchy
- **Display** (800, clamp(2.35rem, 5.6vw, 4.1rem), 1.04, -0.035em): the homepage headline. Inner page headlines currently use 800 at 48px on desktop.
- **Headline** (800, 30px on phones and 36px from 640px, tight tracking): section headings.
- **Title** (700, 18px): card and step headings. Service cards on the homepage go up to 30px at 800.
- **Body** (400, 16px, 1.625): paragraphs. Section intros use 18px. Blog text uses 17px at 1.75.
- **Label** (600, 14px): buttons, facts, links and form headings. Small notes use 12px at 400.

### Named Rules
**The Weight Before Color Rule.** Emphasis comes from size and weight. A headline is one color from start to finish.

## Layout

Content sits in a 1280px container with 16px side padding, 24px from 640px and 32px from 1024px. Reading blocks narrow to 672px or 768px. The closing call to action uses 896px.

Sections usually have 80px of space above and below. Homepage sections use 56px on phones and 80px on desktop. Backgrounds alternate between Page and Surface so each section reads as its own sheet.

Breakpoints are 640px, 768px and 1024px. Cards go from one column to two or three. The homepage hero splits at 1024px into headline and report card. On phones the form comes before the report image.

## Elevation & Depth

Mostly flat. Borders and background changes separate things, and shadow is saved for what matters most on the page.

### Shadow Vocabulary
- **Report card** (`0 1px 2px rgb(15 23 42 / .04), 0 24px 48px -16px rgb(29 78 216 / .18)`): the hero listing check card.
- **Card hover** (`0 20px 40px -20px rgb(29 78 216 / .25)`): clickable service cards, together with a blue border.
- **Header after scroll** (`0 1px 16px rgba(0, 0, 0, 0.1)`): the white header once the page moves.

### Named Rules
**The One Raised Thing Rule.** Each screen has at most one element with a large shadow, and it is the thing we want the visitor to use.

## Shapes

Softly rounded throughout. Buttons use 8px, inputs 10px, small cards and accordions 12px, standard cards 16px, the hero report card 18px and the two main service cards 24px. Chips and badges are full pills. Borders are 1px in Border, turning Rank Blue on hover or when a plan is highlighted.

## Components

### Buttons
Solid and plain. The label says exactly what happens next.
- **Primary:** Rank Blue with white 600 text, 8px corners, 12px by 28px padding. Hover goes to Deep Rank Blue and grows to 1.02. Pressed shrinks to 0.97.
- **Outline:** 2px Rank Blue border and text on light backgrounds. Hover fills with Rank Blue.
- **On dark:** transparent with a 2px white border at 30%. Hover raises the border to 70%.
- **Focus:** 3px Light Rank Blue outline with a 3px offset, on every interactive element.

### Chips
Small city links on navy. 32px tall pills with a thin white border at 20%. Hover turns the border and text Sky Link.

### Cards
White, 1px border, 16px corners, 24px padding, no shadow at rest. A clickable card gets a blue border and the card hover shadow.

### Pricing Card
Two parts: price and button on top, contents below. The price is 36px at 800, with "plus sales tax" directly under it. The recommended plan gets a Rank Blue border, a light blue header and a small pill badge.

### Inputs
White or Surface fill, 1px border, 16px text so phones don't zoom in. The homepage field is 50px tall with 10px corners. Focus shows a Rank Blue outline or ring. Required fields carry a red asterisk.

### FAQ Accordion
White rows with 12px corners and 12px gaps. The plus sign turns 45 degrees when open. It uses the native details element, so it works without scripts.

### Navigation
Navy header with a thin Rank Blue bar above it holding the phone number. After scrolling, the header turns white with navy text. On phones, a call icon and menu button stay visible, and the listing check sits in a navy bar at the bottom on most pages.

### Report Card
The signature piece. A real client's listing score sits beside the form that produces one for the visitor. It must show a real, dated report from a named client who approved it.

### Motion
Hover and press changes take 0.12 to 0.25 seconds. Sections start at 40% opacity and rise 12px into place over 0.3 seconds, so content is never blank. Reduced motion turns this off.

## Do's and Don'ts

### Do:
- **Do** keep every page to Rank Blue, the navies and the cool neutrals.
- **Do** put the price, the tax note and the terms next to the button they belong to.
- **Do** use Sky Link (#93c5fd) for links on navy.
- **Do** label any mockup as an example.
- **Do** show the tax note directly under each listed price.
- **Do** check phone and desktop before calling a page finished.

### Don't:
- **Don't** use gold for anything except review stars.
- **Don't** color part of a headline to make it stand out.
- **Don't** use purple, indigo (#312e81) or purple gradients.
- **Don't** add small all-caps labels above headings.
- **Don't** put an arrow on every button and link.
- **Don't** show stats that aren't real measurements.
- **Don't** use a fake browser window or fake search result as the main image.

## Known Drift

Found on 2026-12-29. These break the rules above and are recorded so nobody copies them.

1. **Inter was not loading.** Fixed in `src/styles/global.css` on 2026-12-29 by asking for `Inter Variable`, the name the installed package uses. Keep that name first in `--font-sans`.
2. **Gold outside the stars.** `.gradient-text` colors headlines and stats on city, ads, automation and blog pages, plus the footer logo. The hero checkmarks and `.grade-submit` are gold too. Gold text on Page is also very hard to read.
3. **Indigo gradient.** `#312e81` is still in inner page heroes such as About. The blog `.callout` still has a purple tint.
4. **Two hero styles.** The homepage uses flat Hero Navy with a glow. Inner pages use blue gradients with a dot grid.
5. **Mixed section headings.** Some are 800 and left aligned, others 700 and centered.
6. **Faint plan text.** "Upgrade to access" items on pricing cards use Slate Text at 40% and 50%, which is too light to read easily.
7. **Fake search result.** City pages lead with a mockup browser. It is labeled as an example, but it takes the spot where real proof should go.
8. **Double arrow.** The Increase Call Plan button on Pricing shows two arrows.
