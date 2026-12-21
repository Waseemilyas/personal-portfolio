---
name: verify-portfolio
description: Drive the real portfolio pages, capability map and mobile navigation after a change, retaining browser evidence and cleanup receipts.
---

# Verify the portfolio

From a clean checkout, on a machine with Python 3 and a global `agent-browser` with Chrome (do not add browser
automation to this package):

```bash
pnpm install --frozen-lockfile
pnpm build
python3 .agents/skills/verify-portfolio/drive.py --out .audit/browser-local
```

The output directory must not exist, and the helper refuses source changes or a stale build. It serves `_site/` on
its own loopback port and walks every page and interaction. After a deploy, build the merged revision and add
`--url https://waseemilyas.uk` (read-only).

Read the screenshots: a passed DOM check cannot show legibility, and if you cannot view images, say they were unread.
A partial receipt is not a pass. A new interaction needs a step in the helper; a screenshot alone does not exercise it.

When editing the helper: Chrome cannot screenshot with scripts disabled, and in that session you must jump to a click
target (`scrollIntoView` with `behavior: 'instant'`) or the click lands mid-scroll. Every `agent-browser` process
costs about 50 ms, so batch steps that go together.

It does not prove physical phones, Safari, screen readers, touch, mail handlers or audio playback.
