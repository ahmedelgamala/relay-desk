// Turns tool receipts into the report. Nothing here reads the model's text, so a model
// cannot change, invent or drop a fact that the report shows as vendor evidence.

export const providers = [
  {id: "northline", name: "Northline Edge", origin: "@@NORTHLINE@@"},
  {id: "harbor", name: "Harbor Queue", origin: "@@HARBOR@@"}
];

// Record what happens to each vendor during one run: the visitor's decision, the receipt
// of the vendor's own read action, and the runtime's reason when a read did not happen.
export function watchRun(engine, ask) {
  const run = {decisions: new Map(), receipts: new Map(), problems: new Map()};
  engine.onConsent = async info => {
    const provider = providers.find(peer => new URL(peer.origin).host === info.peerOrigin);
    // Only the two published vendors can be approved here.
    const decision = provider ? await ask(provider, info) : "decline";
    if (provider) run.decisions.set(provider.id, decision);
    return decision;
  };
  const execute = engine.actions.execute.bind(engine.actions);
  engine.actions.execute = async (plan, confirm, invocationId) => {
    const receipts = await execute(plan, confirm, invocationId);
    plan.forEach(({entry}, index) => {
      const provider = providers.find(peer => peer.origin === new URL(entry.base).origin);
      const receipt = receipts?.[index];
      if (!provider || entry.name !== "read_incident" || !receipt) return;
      if (receipt.status === "succeeded") {
        run.receipts.set(provider.id, {result: structuredClone(receipt.result), readAt: new Date().toISOString()});
      } else run.problems.set(provider.id, receipt.error || "The read did not finish.");
    });
    return receipts;
  };
  engine.trace.addEventListener("event", ({detail}) => {
    const provider = providers.find(peer => new URL(peer.origin).host === detail.peerOrigin);
    if (provider && detail.phase === "end" && detail.status === "error") run.problems.set(provider.id, detail.error);
  });
  return run;
}

const text = value => typeof value === "string" && value !== "";

function validRecord(record, provider, incident) {
  return record?.name === provider.name && record.key === incident
    && /^[A-Z]+-[0-9]+$/.test(record.record) && record.source === provider.origin + "/#" + record.record
    && ["status", "start", "impact", "updated"].every(field => text(record[field]))
    && (record.verification === null || text(record.verification))
    && Array.isArray(record.updates) && record.updates.every(update => text(update?.at) && text(update?.text));
}

export function sourcesFor(run, incident) {
  return providers.map(provider => {
    const receipt = run.receipts.get(provider.id);
    if (receipt && validRecord(receipt.result, provider, incident)) {
      return {...provider, state: "Read", evidence: receipt.result, readAt: receipt.readAt};
    }
    if (run.decisions.get(provider.id) === "decline") return {...provider, state: "Skipped", evidence: null};
    const reason = receipt ? "The vendor's reply was not a valid record for " + incident + "."
      : run.problems.get(provider.id) || (run.decisions.has(provider.id)
        ? "The vendor's agent returned no record." : "The agents did not ask this vendor.");
    return {...provider, state: "Unavailable", evidence: null, reason};
  });
}

export function evidenceFields(evidence) {
  return [
    ["Vendor status", evidence.status],
    ["First observed", evidence.start],
    ["Reported impact", evidence.impact],
    ["Last update", evidence.updated],
    ["Recovery evidence", evidence.verification || "No verification window published"]
  ];
}

// Each item is a list of strings and records. A record is shown as a link to its source.
export function reviewItems(sources) {
  const items = [];
  const [first, second] = sources.map(source => source.evidence);
  if (first && second && first.status !== second.status) {
    items.push(["Reconcile recovery status. " + first.status + " (", first, ") and " + second.status + " (", second,
      ") were reported at different layers. Confirm end-to-end recovery."]);
  }
  for (const {name, evidence, state} of sources) {
    if (!evidence) {
      items.push([name + (state === "Skipped" ? " was skipped. " : " could not be read. ")
        + "Review the vendor record before closing the incident."]);
    } else if (!evidence.verification) {
      items.push(["Request a recovery verification window from " + name + " (", evidence, ")."]);
    }
  }
  if (!items.length) items.push(["Review both verification windows. Confirm end-to-end recovery and the next owner."]);
  return items;
}

export function handoffText({incident, title, sources, summary, inference}) {
  const lines = ["# Incident handoff: " + incident + " | " + title, ""];
  for (const {name, evidence, state, readAt, reason} of sources) {
    lines.push("## " + name + (evidence ? " (" + evidence.record + ")" : ""), "");
    if (evidence) {
      lines.push("- Source: " + evidence.source, "- Read at: " + readAt,
        ...evidenceFields(evidence).map(([label, value]) => "- " + label + ": " + value),
        "- Vendor updates:", ...evidence.updates.map(update => "  - " + update.at + ": " + update.text));
    } else lines.push(state === "Skipped" ? "- Skipped by the responder. Not contacted." : "- Evidence unavailable. " + reason);
    lines.push("");
  }
  lines.push("## Human review / open questions", "", ...reviewItems(sources).map(parts => "- " + parts.map(part =>
    typeof part === "string" ? part : part.record).join("")), "");
  if (summary) lines.push("## AI summary (check it against the records above)", "", summary, "");
  lines.push("Inference: " + inference);
  return lines.join("\n");
}
