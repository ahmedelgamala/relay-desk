import {incidentAction} from "../site-actions.js";

export function registerActions(actions) {
  actions.register(incidentAction({availability: "bridge", callerOrigins: ["@@HANDOFF@@"]}));
}
