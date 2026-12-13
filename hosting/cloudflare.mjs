// Build the three sites for Cloudflare Workers on custom domains, into cloudflare/<site>/.
//   node hosting/cloudflare.mjs [base domain]
// Then, in each folder: wrangler deploy
import {cp, mkdir, rm, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "../build.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const domain = process.argv[2] || "sayfcloud.com";
const NAMES = {handoff: "relay-desk", northline: "northline-status", harbor: "harbor-status"};
const out = join(ROOT, "cloudflare");
const origins = Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [id, `https://${name}.${domain}`]));
const built = await build(origins, join(ROOT, "cloudflare-build"));
await rm(out, {recursive: true, force: true});

for (const [id, name] of Object.entries(NAMES)) {
  const folder = join(out, id);
  await mkdir(folder, {recursive: true});
  await cp(join(built, id), join(folder, "site"), {recursive: true});
  for (const file of ["relay-inference.js", "incidents.js"]) await cp(join(ROOT, "src/handoff", file), join(folder, file));
  await cp(join(ROOT, "hosting/cloudflare-worker.js"), join(folder, "worker.js"));
  const open = ["/agent-manifest.json", `/${id}.network.json`, "/links.json", "/agent-mcp.json",
    "/.well-known/nsdeploy.json", "/.well-known/nsdeploy-agent.json"];
  await writeFile(join(folder, "site/_headers"), open.map(path => path + "\n  Access-Control-Allow-Origin: *\n").join("")
    + "/*.html\n  Cache-Control: no-cache, no-transform\n"
    + "/runtime/sandbox-worker.js\n  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'\n");
  await writeFile(join(folder, "wrangler.json"), JSON.stringify({
    name: "relay-desk-" + id, main: "worker.js", compatibility_date: "2026-11-01", workers_dev: false, preview_urls: false,
    routes: [{pattern: `${name}.${domain}`, custom_domain: true}],
    assets: {directory: "./site", binding: "ASSETS", html_handling: "none", not_found_handling: "none",
      run_worker_first: ["/", "/index.html"]},
    ...(id === "handoff" ? {vars: {OFFLINE_DEMO: "on"}} : {})
  }, null, 2) + "\n");
}
await rm(built, {recursive: true, force: true});
console.log("Built", out);
