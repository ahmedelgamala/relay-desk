import {records} from "./record.js";

export function incidentAction(options = {}) {
  return {
    name: "read_incident",
    description: "Read one public synthetic incident record by its incident key. Returns the vendor's status, times, impact, updates, recovery verification window and source URL. Read only.",
    effect: "read",
    inputSchema: {
      type: "object",
      properties: {key: {type: "string", enum: Object.keys(records)}},
      required: ["key"],
      additionalProperties: false
    },
    execute: ({key}) => Object.hasOwn(records, key) ? records[key] : {ok: false, reason: "Unknown public incident key"},
    ...options
  };
}
export function registerActions(actions) {
  actions.register(incidentAction());
}
