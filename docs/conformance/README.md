# Stage 1 conformance reports

Output of `conformance/check_site.mjs` from https://github.com/cognizant-ai-labs/agentic-web
(commit 2775370, 2026-12-24).

| File | Site | Result |
| --- | --- | --- |
| `2026-12-25-before-fixes-relay-desk.txt` | Live main site before this update, no key | FAIL (N10 network.grounded, P1 page.runs) |
| `2026-12-25-local-build-relay-desk.txt` | This version on `127.0.0.1`, `--local-site --scripted-only` | PASS |
| `2026-12-25-local-build-northline-status.txt` | The same, Northline Edge | PASS |
| `2026-12-25-local-build-harbor-status.txt` | The same, Harbor Queue | PASS |
| `2026-12-25-live-no-key-relay-desk.txt` | Live main site after the deploy of 2026-12-25, no key | PASS |
| `2026-12-25-live-no-key-northline-status.txt` | The same, Northline Edge | PASS |
| `2026-12-25-live-no-key-harbor-status.txt` | The same, Harbor Queue | PASS |

These runs skip the one real model request, which needs a provider key. Reports with
that request are added once it has run.
