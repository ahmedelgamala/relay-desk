import assert from "node:assert/strict";
import {beforeEach, test} from "node:test";
import {FREE_MODELS, withFreeModels} from "../src/handoff/free-models.js";
import {KEY, LOCAL_ORIGINS, OPENROUTER, contacted, goodModel, handoff, resetWorld, sse, world} from "./harness.mjs";

const direct = globalThis.fetch;
const [first, second, third] = FREE_MODELS;
let reports, writer, waits;
const asked = () => world.requests.filter(({url}) => url === OPENROUTER + "/api/v1/chat/completions").map(({body}) => JSON.parse(body).model);
const good = body => new Response(sse(goodModel()(body)), {headers: {"Content-Type": "text/event-stream"}});
const error = (status, message, metadata) => new Response(JSON.stringify({error: {code: status, message, metadata}}), {status});
const upstream = () => error(429, "Provider returned error", {raw: first + " is temporarily rate-limited upstream"});
const run = (model = first, options = {}) => handoff("PAY-203", {...options, engineOptions: {routerOverride: OPENROUTER + "/api/v1", modelOverride: model}});

beforeEach(() => {
  resetWorld();
  [reports, writer, waits] = [[], "", []];
  globalThis.fetch = withFreeModels(direct, {report: entry => reports.push(entry), answered: model => { writer = model; },
    sleep: async ms => { waits.push(ms); }});
});

const failures = {
  "429 from the provider": upstream,
  "502": () => error(502, "Bad gateway"),
  "404 no endpoint": () => error(404, "No endpoints found"),
  "an error inside a 200 stream": () => new Response(": OPENROUTER PROCESSING\n\ndata: {\"error\":{\"code\":502,\"message\":\"Provider returned error\"},\"choices\":[{\"delta\":{\"content\":\"\"},\"finish_reason\":\"error\"}]}\n\n"),
  "an error as a 200 JSON body": () => new Response(JSON.stringify({error: {message: "Provider returned error", code: 429}})),
  "an empty reply": () => new Response(sse({content: ""})),
  "a call to an unknown tool": () => new Response(sse({tool_calls: [{index: 0, id: "x", function: {name: "made_up", arguments: "{}"}}]})),
  "a dropped connection": () => { throw new TypeError("Failed to fetch"); }
};
for (const [name, fail] of Object.entries(failures)) test("a run finishes on the next free model after " + name, async () => {
  world.openrouter = body => body.model === first ? fail() : good(body);
  const {sources, error: failure, answer} = await run();
  assert.equal(failure, null);
  assert.deepEqual(sources.map(({state}) => state), ["Read", "Read"]);
  assert.match(answer, /NE-8421/);
  assert.equal(writer, second);
  assert.equal(asked().filter(model => model === first).length, 1, "a failed model is not asked again");
  assert.equal(reports[0].next, second);
});

test("models that failed are not asked again later in the run", async () => {
  let calls = 0;
  world.openrouter = body => body.model === first || body.model === second && ++calls > 1 ? upstream() : good(body);
  assert.equal((await run()).error, null);
  assert.equal(writer, third);
  assert.deepEqual(asked().slice(0, 5), [first, second, second, third, third]);
});

test("a model that fails in the middle of a run is replaced there", async () => {
  let calls = 0;
  world.openrouter = body => body.model === first && ++calls > 2 ? upstream() : good(body);
  const {sources, error: failure} = await run();
  assert.equal(failure, null);
  assert.deepEqual(sources.map(({state}) => state), ["Read", "Read"]);
  assert.equal(writer, second);
});

test("the fallback still asks before each vendor", async () => {
  world.openrouter = body => [first, second].includes(body.model) ? upstream() : good(body);
  const {sources} = await run(first, {skip: ["harbor"]});
  assert.deepEqual(sources.map(({state}) => state), ["Read", "Skipped"]);
  assert.equal(writer, third);
  assert(!contacted(LOCAL_ORIGINS.harbor));
});

test("only free models are tried, and the key goes only to OpenRouter", async () => {
  world.openrouter = upstream;
  const {error: failure} = await run();
  assert.match(failure.message, /All free OpenRouter models are busy/);
  assert.deepEqual([...new Set(asked())], FREE_MODELS);
  assert.equal(asked().length, FREE_MODELS.length * 2, "two rounds, then a clear message");
  assert.deepEqual(waits, [10000]);
  assert(FREE_MODELS.every(model => /:free$|^openrouter\/free$/.test(model)));
  for (const {origin, headers, url, body} of world.requests) {
    if (origin !== OPENROUTER) assert(!JSON.stringify([headers, url, body]).includes(KEY));
  }
});

test("a paid model is never replaced", async () => {
  world.openrouter = upstream;
  const {error: failure} = await run("qwen/qwen3.8-flash");
  assert.match(failure.message, /429/);
  assert.deepEqual(asked(), ["qwen/qwen3.8-flash"]);
});

test("a rejected key stops at once", async () => {
  world.openrouter = () => error(401, "User not found.");
  assert.match((await run()).error.message, /Check the key/);
  assert.equal(asked().length, 1);
});

const accountLimit = (period, reset) => error(429, "Rate limit exceeded: free-models-per-" + period + ". ", {headers: {"X-RateLimit-Reset": String(reset)}});
test("the account's minute limit waits once, then goes on with the same model", async () => {
  let calls = 0;
  world.openrouter = body => ++calls === 1 ? accountLimit("min", Date.now() + 9000) : good(body);
  assert.equal((await run()).error, null);
  assert.equal(waits.length, 1);
  assert.equal(writer, first);
});

test("the account's daily limit is explained, without trying the other models", async () => {
  world.openrouter = () => accountLimit("day", Date.now() + 9e6);
  assert.match((await run()).error.message, /used its free requests for today/);
  assert.equal(asked().length, 1);
});
