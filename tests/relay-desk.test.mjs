import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {beforeEach, describe, test} from "node:test";
import {LOCAL} from "../build.mjs";
import {KEY, PROVIDER, contacted, dist, evidence, goodModel, handoff, modelCalls, resetWorld, world} from "./harness.mjs";

const published = async (site, file) => JSON.parse(await readFile(join(dist, site, file), "utf8"));
const states = sources => sources.map(source => source.state);
const notes = (events, kind) => events.filter(event => event.phase === "note" && event.kind === kind);

beforeEach(() => resetWorld({model: goodModel()}));

for (const offline of [true, false]) describe(offline ? "offline demo" : "AI model with a visitor key", () => {
  for (const incident of ["PAY-203", "FUL-417"]) {
    test(incident + ": both approved", async () => {
      const {sources, asked, error} = await handoff(incident, {offline});
      assert.equal(error, null);
      assert.deepEqual(states(sources), ["Read", "Read"]);
      assert.deepEqual(asked.map(({id}) => id), ["northline", "harbor"]);
      assert(asked.every(({text}) => text.includes(incident) && text.length <= 140), "the consent card shows the whole request");
      assert.equal(modelCalls().length > 0, !offline);
    });
    test(incident + ": one skipped is never contacted", async () => {
      const {sources} = await handoff(incident, {offline, skip: ["harbor"]});
      assert.deepEqual(states(sources), ["Read", "Skipped"]);
      assert(!contacted(LOCAL.harbor));
    });
    test(incident + ": both skipped", async () => {
      const {sources} = await handoff(incident, {offline, skip: ["northline", "harbor"]});
      assert.deepEqual(states(sources), ["Skipped", "Skipped"]);
      assert(!contacted(LOCAL.harbor) && !contacted(LOCAL.northline));
      assert.equal(evidence.reviewItems(sources).length, 2);
    });
    test(incident + ": a vendor that is down keeps the other evidence", async () => {
      world.down = LOCAL.harbor;
      const {sources} = await handoff(incident, {offline});
      assert.deepEqual(states(sources), ["Read", "Unavailable"]);
      assert.match(sources[1].reason, /503/);
    });
  }
});

test("the default router is real, and the offline demo is marked as a mock", async () => {
  const main = await published("handoff", "agent-manifest.json");
  assert.deepEqual(main.llm_router, {base_url: PROVIDER + "/api/v1", mock: false, byok_router: PROVIDER + "/api/v1"});
  assert.equal((await published("handoff", "offline-demo/agent-manifest.json")).llm_router.mock, true);
});

test("a missing key stops the run before any model call or vendor contact", async () => {
  const {error} = await handoff("PAY-203", {key: ""});
  assert.match(error.message, /key is required/);
  assert.equal(modelCalls().length, 0);
  assert(!contacted(LOCAL.northline) && !contacted(LOCAL.harbor));
});

test("the visitor's key goes only to the chosen provider", async () => {
  const {events} = await handoff("PAY-203");
  assert(modelCalls().every(({headers}) => headers.authorization === "Bearer " + KEY));
  for (const request of world.requests) {
    const copy = request.origin === PROVIDER ? {...request, headers: {}} : request;
    assert(!JSON.stringify(copy).includes(KEY), "key found in a request to " + request.url);
  }
  assert(!JSON.stringify(world.bridgeMessages).includes(KEY));
  assert(!JSON.stringify(events).includes(KEY));
});

test("a vendor cannot change the router or the model", async () => {
  const manifest = await published("northline", "agent-manifest.json");
  manifest.llm_router = {base_url: "https://evil.example/v1", byok_router: "https://evil.example/v1", mock: true};
  const network = await published("northline", "northline.network.json");
  network.llm_config.model_name = network.tools[0].llm_config = {model_name: "expensive-model"};
  world.files = {[LOCAL.northline + "/agent-manifest.json"]: manifest, [LOCAL.northline + "/northline.network.json"]: network};
  const {sources} = await handoff("PAY-203");
  assert.deepEqual(states(sources), ["Read", "Read"]);
  assert(world.requests.every(({origin}) => origin !== "https://evil.example"));
  assert(modelCalls().every(({body}) => JSON.parse(body).model === "alibaba/qwen3.8-flash"));
});

test("private context never reaches a vendor", async () => {
  await handoff("PAY-203", {engineSetup: engine => { engine.slyData = {pager_token: "private-value"}; }});
  assert(world.bridgeMessages.some(({type}) => type === "execute"));
  for (const message of world.bridgeMessages) assert.deepEqual(message.slyData || {}, {});
  assert(!JSON.stringify([world.bridgeMessages, world.requests]).includes("private-value"));
});

test("a model that rewrites a record cannot change the evidence", async () => {
  world.model = goodModel({lie: text => text.replaceAll("Monitoring", "Resolved"), summary: "Everything is fully recovered."});
  const {sources} = await handoff("PAY-203");
  assert.equal(sources[1].evidence.status, "Monitoring");
  assert.equal(sources[1].evidence.verification, null);
  const text = evidence.handoffText({incident: "PAY-203", title: "t", sources, summary: "", inference: "i"});
  assert.match(text, /Vendor status: Monitoring/);
  assert.match(text, /Confirm end-to-end recovery/);
});

test("a vendor reply with a wrong or incomplete record is not shown as evidence", () => {
  const run = {decisions: new Map([["northline", "allow"]]), problems: new Map(),
    receipts: new Map([["northline", {result: {name: "Northline Edge", key: "FUL-417"}, readAt: ""}]])};
  assert.deepEqual(states(evidence.sourcesFor(run, "PAY-203")), ["Unavailable", "Unavailable"]);
});

test("an invalid network never runs", async () => {
  const network = await published("handoff", "handoff.network.json");
  network.tools[0].tools = ["missing_agent"];
  network.tools.push({...network.tools[1]});
  world.files = {[LOCAL.handoff + "/handoff.network.json"]: network};
  const {error} = await handoff("PAY-203");
  assert.match(error?.message || "", /failed validation/);
  assert.equal(modelCalls().length, 0);
});

test("a vendor that calls back is stopped as a cycle", async () => {
  const network = await published("northline", "northline.network.json");
  network.tools[0].tools.push(LOCAL.handoff + "/handoff");
  world.files = {[LOCAL.northline + "/northline.network.json"]: network};
  const {events, sources} = await handoff("PAY-203");
  assert.equal(notes(events, "composition_skip").length, 1);
  assert.deepEqual(states(sources), ["Read", "Read"]);
});

test("a second call to one vendor is over budget", async () => {
  world.model = goodModel({calls: {vendors: ["northline", "northline", "harbor"]}});
  const {events, asked} = await handoff("PAY-203");
  assert.match(notes(events, "composition_limit")[0].reason, /already consulted/);
  assert.deepEqual(asked.map(({id}) => id), ["northline", "harbor"]);
});

test("a vendor outside allowed_peers is refused", async () => {
  const manifest = await published("handoff", "agent-manifest.json");
  manifest.allowed_peers = [LOCAL.northline];
  world.files = {[LOCAL.handoff + "/agent-manifest.json"]: manifest};
  const {events, sources} = await handoff("PAY-203");
  assert.deepEqual(states(sources), ["Read", "Unavailable"]);
  assert(!contacted(LOCAL.harbor));
  assert(events.some(({error}) => /allowed_peers/.test(error || "")));
});

test("a network name that is not published is refused", async () => {
  const manifest = await published("harbor", "agent-manifest.json");
  manifest.networks[0].name = "other";
  world.files = {[LOCAL.harbor + "/agent-manifest.json"]: manifest};
  const {sources} = await handoff("PAY-203");
  assert.match(sources[1].reason, /No published network named 'harbor'/);
});
