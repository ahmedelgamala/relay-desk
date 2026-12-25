// Build the three sites from src/ and the vendored agentify-website kit.
//
//   node build.mjs                      local origins, for serve.mjs and the tests
//   node build.mjs --release            the public origins, into release/
//   node build.mjs --origins A B C --out DIR
import {cp, mkdir, readFile, readdir, rm, writeFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {handoffManifest, offlineManifest, partnerManifest} from "./src/manifests.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const KIT = join(ROOT, "vendor/agentify-website");
export const LOCAL = {handoff: "http://127.0.0.1:8731", northline: "http://localhost:8732", harbor: "http://127.0.0.1:8733"};
const PUBLIC = {
  handoff: "https://relay-desk-incident-handoff.ready-civet-2730.chatgpt.site",
  northline: "https://relay-desk-northline-status.ready-civet-2730.chatgpt.site",
  harbor: "https://relay-desk-harbor-status.ready-civet-2730.chatgpt.site"
};
const BRANDS = {northline: "Northline Edge", harbor: "Harbor Queue"};

async function fill(folder, values) {
  for (const entry of await readdir(folder, {recursive: true, withFileTypes: true})) {
    if (!entry.isFile() || !/\.(js|json|hocon|html)$/.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    const text = (await readFile(file, "utf8")).replace(/\r\n/g, "\n");
    await writeFile(file, text.replace(/@@([A-Z]+)@@/g, (_, name) => {
      if (!values[name]) throw Error(`Unknown placeholder ${name} in ${file}`);
      return values[name];
    }));
  }
}

export async function build(origins = LOCAL, out = join(ROOT, "dist"), {quiet = false} = {}) {
  for (const origin of Object.values(origins)) {
    if (new URL(origin).origin !== origin) throw Error("Use a bare origin: " + origin);
  }
  if (new Set(Object.values(origins)).size !== 3) throw Error("Each site needs its own origin.");
  await rm(out, {recursive: true, force: true});
  const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + "\n");
  for (const id of ["handoff", "northline", "harbor"]) {
    const site = join(out, id);
    await mkdir(site, {recursive: true});
    if (id !== "handoff") {
      await cp(join(ROOT, "src/partner"), site, {recursive: true});
      await cp(join(site, "network.hocon"), join(site, id + ".hocon"));
      await rm(join(site, "network.hocon"));
      await cp(join(KIT, "templates/assistant.css"), join(site, "assistant.css"));
    }
    await cp(join(ROOT, "src", id), site, {recursive: true});
    await fill(site, {HANDOFF: origins.handoff, NORTHLINE: origins.northline, HARBOR: origins.harbor, ID: id, BRAND: BRANDS[id]});
    await json(join(site, "agent-manifest.json"), id === "handoff" ? handoffManifest(origins) : partnerManifest(id, BRANDS[id]));
    if (id === "handoff") await json(join(site, "offline-demo/agent-manifest.json"), offlineManifest(origins));
    await cp(join(KIT, "runtime"), join(site, "runtime"), {recursive: true});
    const args = [join(KIT, "scripts/build_network.mjs"), join(site, id + ".hocon"), "--manifest", join(site, "agent-manifest.json")];
    execFileSync(process.execPath, args, {stdio: quiet ? "ignore" : "inherit"});
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--origins");
  const release = args.includes("--release");
  const origins = at >= 0 ? {handoff: args[at + 1], northline: args[at + 2], harbor: args[at + 3]} : release ? PUBLIC : LOCAL;
  const out = args.includes("--out") ? resolve(args[args.indexOf("--out") + 1]) : join(ROOT, release ? "release" : "dist");
  console.log("Built", await build(origins, out));
}
