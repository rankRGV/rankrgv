# RankRGV website: rules for every agent

Local workspace rules: `C:\Users\Eddie\Desktop\RankRGVMarketingTeam\CLAUDE.md` (no thin pages, content dates, writing style). Read it when it is on this machine.

## Verify before anything ships

1. After any change to site files, run the check and look at the screenshots it saves. The steps are in `.claude/skills/verify/SKILL.md`.

   ```
   python -I -X utf8 .claude/skills/verify/scripts/verify.py
   ```

2. Before merging a PR, merge `origin/main` into it locally and run the check on that result. A merge on GitHub skips the push gate below.
3. Don't ship on FAIL, and never use `git push --no-verify`. If the check itself is broken, stop and tell Eddie.
4. When you report back, say it passed and list what it could not check.

`git push` runs the check by itself when site files changed. In a new clone, turn that on once with `python -I -X utf8 .claude/skills/verify/scripts/verify.py --install-hook`.
