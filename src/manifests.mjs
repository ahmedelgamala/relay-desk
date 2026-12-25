// The manifests of the three sites. build.mjs writes them as agent-manifest.json.
const OTARI = "https://api.otari.ai/api/v1";

// The published default router and model need a key from the visitor (BYOK).
const router = {base_url: OTARI, mock: false, byok_router: OTARI};

function manifest({id, brand, description, queries, llm_router = router, hocon = `./${id}.network.json`, peers = [], note, actions}) {
  return {
    brand,
    networks: [{name: id, front_man: id + "_agent", hocon, description, tags: ["incident-handoff"], sample_queries: queries}],
    llm_router,
    allowed_peers: peers,
    peer_policy: {mode: "closed", deny_origins: [], note},
    agent_mcp: {
      protocol: "nsdeploy-agent-mcp/v1", network: id, front_man: id + "_agent", available: false,
      reason: "This is a static bundle; a public MCP facade requires an application host."
    },
    theme: {primary: "#17534a"},
    linking: {
      protocol: "nsdeploy-link/v1",
      exports: [{network: id, front_man: id + "_agent", aliases: [id, id + "_agent"], url: id}],
      imports: [],
      link_updates: {mode: "browser-local"}
    },
    deployment: {
      mode: "static", self_contained_runtime: true, browser_mock: false, direct_byok: !llm_router.mock,
      direct_mcp_requires_cors: true, public_mcp_facade: false
    },
    ...(actions ? {actions} : {})
  };
}

// Relay Desk's own read action. "effects" states that it only reads. The bridge page is
// what a calling site loads first. Relay Desk shares no action through it.
const handoffActions = folder => ({version: 1, module: folder + "site-actions.js", bridge: folder + "bridge/action-bridge.html",
  agentTools: ["get_incident"], effects: {read: ["get_incident"]}});

const handoff = origins => ({
  id: "handoff",
  brand: "Relay Desk",
  description: "Compile a cited, read-only incident handoff across vendor status networks.",
  queries: ["Prepare the handoff for PAY-203.", "Prepare the handoff for FUL-417.", "Prepare the handoff for LOG-552."],
  peers: [origins.northline, origins.harbor],
  note: "Only the listed vendors, and only after the visitor approves each read.",
  actions: handoffActions("./")
});

export const handoffManifest = origins => manifest(handoff(origins));

// The same network on a scripted router, for visitors without a key. It is marked as a mock.
export const offlineManifest = origins => {
  const local = origins.handoff + "/local-inference";
  return manifest({...handoff(origins), brand: "Relay Desk (offline demo, no AI model)",
    hocon: "../handoff.network.json", actions: handoffActions("../"), llm_router: {base_url: local, mock: true, byok_router: OTARI}});
};

export const partnerManifest = (id, brand) => manifest({
  id, brand,
  description: `Read the public synthetic incident record from ${brand}.`,
  queries: ["Read the incident record for PAY-203.", "Read the incident record for FUL-417.", "Read the incident record for LOG-552."],
  note: "This network calls no other site.",
  actions: {version: 1, module: "./site-actions.js", bridge: "./bridge/action-bridge.html", agentTools: ["read_incident"],
    effects: {read: ["read_incident"]}}
});
