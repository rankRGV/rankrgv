---
name: verify
description: "Check the RankRGV site before shipping: builds it, opens every page on phone and desktop, tests every form without sending a lead, and checks links, phone numbers, copy and cloned pages. Use before committing or pushing any change to the site's pages, components, content, styles or redirects, and whenever Eddie asks if the site is OK. Not for reports, Looms, ads files or docs alone."
user-invocable: true
---

# Verify the RankRGV site

1. From the repo root (run `npm ci` first in a new clone or worktree):

   ```
   python -I -X utf8 .claude/skills/verify/scripts/verify.py
   ```

   It takes about 30 seconds. `--no-build` reuses the current build. `--pages home,contact` limits the browser part while you iterate; do one full run at the end.

2. **Look at the screenshots yourself.** The script prints the folder. Open the phone and desktop image of every page you changed. If you changed a shared component or the styles, open the home page, `/es/`, one service area page, `/contact/`, `/start/demo/` and `/blog/`. Look for anything ugly, cramped, misaligned or unreadable. The script can't judge that.
   - Expected in the images: a blank space where a map or the Cloudflare check would be, and the bottom bar on phones (or the onboarding Next button) drawn across the middle.

3. Try to break what you changed: the longest text, the Spanish page, a small phone, the same tap twice.

4. Fix every new problem and run it again. Don't ship on FAIL.

5. Tell Eddie what ran, what it found, what you fixed, and every line marked NOT CHECKED. If it didn't build or start, give the error.

## Rules

- `git push` runs this check by itself when site files changed, and stops the push on FAIL. Never get around it with `--no-verify`. Merging a PR on GitHub skips that gate, so run the check on the merged result first.
- Never test forms on the live or preview site. A real submit emails a fake lead. The script fakes the reply on a local copy.
- New form, or a form that changed fields or endpoint: update `site.json` in the same commit. The script fails on a form it doesn't know.
- New onboarding client (`src/data/onboarding.ts`): add their `/start/<slug>/` page to `forms`, `utility_pages` and `not_in_sitemap` in `site.json`. Copy the `demo` entry (English) or the `reliableac` one (Spanish).
- `known-issues.json` is only for things Eddie decided to keep, or real problems waiting on someone. Each needs a reason and a date. Never add a line just to get a PASS.
- When the script says a known issue is gone, delete that line.
- A new phone number in the copy fails until it is confirmed and added to `other_phones` with whose it is.
- If `sitemap-lastmod.json` changed, commit it with the page change. The build also rewrites tracked files in `.astro/`; leave those out of the commit.
- `scripts/verify.py` is shared with the Edel, Collision Masters and Cool Aid repos. This copy is ahead of theirs: it also handles forms that send by GET, multi-step forms, a full-address `_redirect`, redirects that take two hops, and weekday ranges. If you copy a version between repos, start from this one. Site details go in `site.json`, never in the script.

## This site is live

A push to `main` goes straight to customers. After Vercel finishes, open the changed page on rankrgv.com and confirm the change is there. Don't submit the form.

## New machine or cloud session

`pip install beautifulsoup4 playwright && playwright install chromium`. The banned word list lives at `~/.claude/hooks/anti-ai-words.json`; without it the script says that check did not run.
