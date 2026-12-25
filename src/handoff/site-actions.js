// Relay Desk's own site action. agent-manifest.json loads this module through
// "actions.module", and "actions.agentTools" offers the action to the agents as
// website_get_incident. It reads the page and changes nothing.
import {incidents} from "./incidents.js";

export function selectedIncident() {
  const key = globalThis.document?.getElementById?.("incident")?.value;
  if (!Object.hasOwn(incidents, key)) return {ok: false, reason: "No incident is selected on the page."};
  return {key, ...incidents[key]};
}

export function registerActions(actions) {
  actions.register({
    name: "get_incident",
    description: "Read the incident the responder selected on this page. Returns its public key, its title and the question the handoff must answer. Read only. Call it once, before collecting evidence.",
    effect: "read",
    inputSchema: {type: "object", properties: {}, additionalProperties: false},
    execute: selectedIncident
  });
}
