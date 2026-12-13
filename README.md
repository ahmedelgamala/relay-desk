# Relay Desk

A read-only incident handoff for an on-call shift change. Relay Desk asks two vendors' own published agent networks for an incident record, with the responder's approval before each read. It then shows what each vendor reported, where they disagree and what is still unverified. Incidents and vendors are synthetic.

Built for the Open Agentic Web Challenge on the [Worldwide Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md), Profile 0.3.

Live: https://relay-desk.sayfcloud.com/

![A finished PAY-203 handoff: Northline reports Mitigated, Harbor reports Monitoring, and the review panel flags the conflict](docs/screenshots/1-pay-203-handoff.png)

## How it works

- `handoff_agent` delegates to `collect_evidence`, which calls the `northline` and `harbor` networks. Each is published on its own origin, and its agents run in the visitor's browser.
- Nothing is requested from a vendor until the responder approves that read. A skipped vendor is never contacted.
- Each vendor shares one read-only action, `read_incident`, through a bridge frame on its own origin.
- The facts in the report come from that action's receipts, never from the model's text. The model writes only the part labelled "AI summary".
- The run log lists the router, agents, contacted sites, decisions, limits and errors.

## Inference

- **AI model (your key):** the published default, hosted Otari with `alibaba/qwen3.8-flash`. Sign in with Otari or OpenRouter, or paste a key for any OpenAI-compatible provider. The key stays in the browser and goes only to that provider. On a free OpenRouter model, a busy or failing model is replaced by another free one (`src/handoff/free-models.js`), so a run can finish without paid credit.
- **Offline demo (no key):** the same network on a scripted router, published separately as `offline-demo/agent-manifest.json` and marked `mock: true`. It uses no AI model. Consent, agents and vendor reads still run.

## Run, test and release

Needs Node.js 22 or newer and no packages.

```
npm start                     # builds, then serves http://127.0.0.1:8731/
npm test                      # 28 checks, no network or key needed
node hosting/cloudflare.mjs   # builds the live sites for Cloudflare Workers into cloudflare/
npm run release               # builds the backup copy of the sites into release/
```

On `localhost` and `127.0.0.1` the runtime also keeps the key in a cookie that other local sites can read. Use a key with a low limit, and select **Delete setup** afterwards.

## Layout

| Path | Content |
| --- | --- |
| `src/handoff/` | Main site: page, evidence rules, settings panel, scripted router |
| `src/partner/` | Page, network and bridge shared by both simulated vendors |
| `src/northline/`, `src/harbor/` | Each vendor's incident records |
| `src/manifests.mjs` | The published manifests |
| `vendor/` | The organizers' kit, unmodified. `UPSTREAM.txt` names the commit |
| `hosting/` | Cloudflare Workers build |
| `tests/` | Runs the built sites with a scripted model and a simulated bridge frame |

To update the runtime, replace `vendor/agentify-website/` from the spec repository, then build and test.

Apache-2.0. See `LICENSE` and `vendor/LICENSE`.
