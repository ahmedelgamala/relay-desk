// Runs the built sites in Node: real runtime and files, a simulated iframe bridge, and a
// scripted model in place of the LLM provider. No request leaves this machine.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {mkdtempSync} from "node:fs";
import {registerHooks} from "node:module";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {LOCAL, build} from "../build.mjs";

export const dist = await build(LOCAL, join(mkdtempSync(join(tmpdir(), "relay-")), "dist"), {quiet: true});
const load = file => import(pathToFileURL(join(dist, file)));
// The runtime imports the site's action module by its URL. Serve it from the built files.
registerHooks({resolve(specifier, context, next) {
  const id = Object.keys(LOCAL).find(name => specifier.startsWith(LOCAL[name] + "/"));
  return next(id ? pathToFileURL(join(dist, id, new URL(specifier).pathname)).href : specifier, context);
}});
export const {Engine} = await load("handoff/runtime/engine.js");
export const evidence = await load("handoff/evidence.js");
export const screen = await load("handoff/screen.js");
export const runLog = await load("handoff/run-log.js");
export const {incidents} = await load("handoff/incidents.js");
export const vendorRecords = {northline: (await load("northline/record.js")).records, harbor: (await load("harbor/record.js")).records};
const {relayCompletion} = await load("handoff/relay-inference.js");
const bridges = new Map([
  [LOCAL.northline, (await load("northline/bridge/bridge-actions.js")).registerActions],
  [LOCAL.harbor, (await load("harbor/bridge/bridge-actions.js")).registerActions]
]);
export const PROVIDER = "https://api.otari.ai";
export const OPENROUTER = "https://openrouter.ai";
export const KEY = "otk_test_only_key";

export const world = {};
export function resetWorld(overrides = {}) {
  Object.assign(world, {requests: [], frames: [], bridgeMessages: [], model: null, down: null, files: {}, selected: ""}, overrides);
}
resetWorld();

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(input);
  const headers = Object.fromEntries(new Headers(options.headers));
  world.requests.push({origin: url.origin, url: url.href, headers, body: options.body || ""});
  if (url.origin === world.down) return new Response("Service unavailable", {status: 503});
  if (url.origin === PROVIDER) return new Response(sse(world.model(JSON.parse(options.body))), {headers: {"Content-Type": "text/event-stream"}});
  if (url.origin === OPENROUTER) return options.body ? world.openrouter(JSON.parse(options.body)) : new Response("", {status: 404});
  if (url.pathname === "/local-inference/chat/completions") return new Response(relayCompletion(options.body));
  const id = Object.keys(LOCAL).find(name => LOCAL[name] === url.origin);
  assert(id, "unexpected request to " + url.href);
  const edited = world.files[url.href];
  if (edited) return new Response(JSON.stringify(edited));
  try { return new Response(await readFile(join(dist, id, url.pathname))); } catch { return new Response("", {status: 404}); }
};

export const sse = delta => "data: " + JSON.stringify({model: "scripted-test", choices: [{index: 0, delta,
  finish_reason: delta.tool_calls ? "tool_calls" : "stop"}]}) + "\n\ndata: [DONE]\n\n";

const listeners = new Set();
globalThis.location = new URL(LOCAL.handoff);
globalThis.window = {
  addEventListener: (type, listener) => type === "message" && listeners.add(listener),
  removeEventListener: (type, listener) => listeners.delete(listener)
};
globalThis.document = {
  // The page's incident picker, which Relay Desk's own site action reads.
  getElementById: id => id === "incident" ? {value: world.selected} : null,
  createElement: () => ({remove() { this.port?.close(); }}),
  body: {append(frame) {
    const origin = new URL(frame.src).origin;
    world.frames.push(origin);
    let definition;
    bridges.get(origin)({register: action => { definition = action; }});
    assert.deepEqual(definition.callerOrigins, [LOCAL.handoff]);
    assert.equal(definition.effect, "read");
    frame.contentWindow = {postMessage(message, target, [port]) {
      assert.equal(target, origin);
      frame.port = port;
      port.onmessage = async ({data}) => {
        world.bridgeMessages.push(data);
        const {execute, callerOrigins, ...entry} = definition;
        port.postMessage({id: data.id, ok: true, value: data.type === "catalog" ? [entry] : await execute(data.args)});
      };
    }};
    queueMicrotask(() => { for (const listener of listeners) {
      listener({source: frame.contentWindow, origin, data: {protocol: "nsdeploy-actions-v1", type: "ready"}});
    } });
  }}
};

// A model that does what the instructions ask. `lie` changes what it writes about records.
export function goodModel({calls = {}, summary = "Northline mitigated (NE-8421). Harbor monitoring (HQ-1193).", lie = text => text} = {}) {
  return ({messages, tools = []}) => {
    const names = tools.map(tool => tool.function.name);
    const results = messages.filter(message => message.role === "tool");
    const key = JSON.stringify(messages).match(/PAY-203|FUL-417|LOG-552/)[0];
    const call = list => ({tool_calls: list.map((name, index) => ({index, id: name + index, type: "function", function: {name,
      arguments: JSON.stringify(name === "website_get_incident" ? {} : name.startsWith("website_") ? {key} : {request: "Read the public synthetic incident record " + key + "."})}}))});
    if (names.includes("collect_evidence")) {
      const next = (calls.front || ["website_get_incident", "collect_evidence"]).find(name =>
        names.includes(name) && !results.some(result => result.name === name));
      return next ? call([next]) : {content: summary};
    }
    if (names.includes("website_read_incident")) return results.length ? {content: lie(results[0].content)} : call(["website_read_incident"]);
    return results.length ? {content: results.map(result => result.content).join("\n")} : call(calls.vendors || ["northline", "harbor"]);
  };
}

export async function handoff(incident, {offline = false, skip = [], key = KEY, engineOptions = {}, engineSetup} = {}) {
  const engine = new Engine(offline ? {originUrl: LOCAL.handoff + "/offline-demo"}
    : {originUrl: LOCAL.handoff, byokKey: key, ...engineOptions});
  const asked = [];
  world.selected = incident;
  const run = evidence.watchRun(engine, async (provider, info) => {
    assert(!contacted(provider.origin), provider.name + " was contacted before consent");
    asked.push({id: provider.id, text: info.requestText});
    return skip.includes(provider.id) ? "decline" : "allow";
  });
  let answer = "", error = null;
  try {
    await engine.loadTop();
    engineSetup?.(engine);
    answer = await engine.run("Prepare the handoff for " + incident + ".");
  } catch (failure) { error = failure; }
  return {engine, run, asked, answer, error, sources: evidence.sourcesFor(run, incident), events: engine.trace.events};
}

export const contacted = origin => world.requests.some(request => request.origin === origin) || world.frames.includes(origin);
export const modelCalls = () => world.requests.filter(request => request.origin === PROVIDER);
export const LOCAL_ORIGINS = LOCAL;
