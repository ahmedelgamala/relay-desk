// Shows what one run did: router, agents, contacted sites, decisions, reads and errors.
// The trace never holds the key or private context values.

export function describeEvent(event) {
  const {kind, phase} = event;
  const failed = event.status === "error" ? " Failed: " + event.error : "";
  if (phase === "note") {
    if (kind === "consent") return event.peerOrigin + " was declined. It was not contacted.";
    if (kind === "untrusted_instruction") {
      return "Untrusted instruction ignored: " + event.vendor + "'s record " + event.record + " (" + event.places.join(", ")
        + ") holds text aimed at an AI model. It was withheld from the model. The vendor status is unchanged.";
    }
    if (kind === "composition_limit") return "Limit reached: " + event.reason + ".";
    if (kind === "composition_skip") return "Cycle stopped: " + event.target + " is already in this call chain.";
    return "";
  }
  if (phase !== "end") return "";
  if (kind === "compile") return "Loaded network " + (event.network || "") + " from " + event.origin + "." + failed;
  if (kind === "model_call") {
    const calls = event.toolCalls?.length ? " It called " + event.toolCalls.join(", ") + "." : "";
    return (event.mock ? "Scripted router step at " : "Model " + (event.respModel || event.model) + " answered at ") + event.routerHost + "." + calls + failed;
  }
  if (kind === "agent") return "Agent " + event.agent + " (" + event.network + ") finished." + failed;
  if (kind === "remote_fetch") return "Loaded the published network from " + event.peerOrigin + "." + failed;
  if (kind === "remote_call") return "Ran " + event.peerOrigin + "'s network in this browser." + failed;
  if (kind === "tool" && event.tool === "website_get_incident") return "Read the selected incident from this page." + failed;
  if (kind === "tool" && event.tool === "website_read_incident") return "Read action at " + event.origin + " returned a receipt." + failed;
  if (failed) return kind + "." + failed;
  return "";
}

let started = 0;

export function addLine(list, text, className = "") {
  const item = document.createElement("li");
  const time = document.createElement("time");
  time.textContent = ((performance.now() - started) / 1000).toFixed(1) + " s";
  item.append(time, " " + text);
  item.className = className;
  list.append(item);
}

export function watchTrace(trace, list) {
  started = performance.now();
  trace.addEventListener("event", ({detail}) => {
    const text = describeEvent(detail);
    if (text) addLine(list, text, detail.status === "error" ? "failed" : detail.kind === "untrusted_instruction" ? "untrusted" : "");
  });
}
