// Synthetic incident records for a simulated vendor. All times are UTC.
const source = "@@HARBOR@@/#";

export const records = Object.freeze({
  "PAY-203": Object.freeze({
    name: "Harbor Queue",
    key: "PAY-203",
    record: "HQ-1193",
    source: source + "HQ-1193",
    status: "Monitoring",
    start: "2026-12-09 14:12 UTC",
    impact: "Payment callback backlog in eu-central, consumers catching up",
    updated: "2026-12-09 14:33 UTC",
    verification: null,
    updates: [
      {at: "2026-12-09 14:17 UTC", text: "Investigating. Payment callback consumers in eu-central are receiving errors from customer endpoints."},
      {at: "2026-12-09 14:33 UTC", text: "Monitoring. Consumers are connected again and the backlog is draining. Some callbacks may arrive late or more than once."}
    ]
  }),
  "FUL-417": Object.freeze({
    name: "Harbor Queue",
    key: "FUL-417",
    record: "HQ-1226",
    source: source + "HQ-1226",
    status: "Resolved",
    start: "2026-12-11 09:17 UTC",
    impact: "Order dispatch queue above its processing delay threshold in eu-central",
    updated: "2026-12-11 09:46 UTC",
    verification: "09:39–09:45 UTC, queue depth and callback latency within baseline",
    updates: [
      {at: "2026-12-11 09:24 UTC", text: "Investigating. Dispatch jobs are waiting longer than 5 minutes while webhook deliveries are retried."},
      {at: "2026-12-11 09:37 UTC", text: "Recovering. Retries are succeeding and queue depth is falling."},
      {at: "2026-12-11 09:46 UTC", text: "Resolved. Queue depth and callback latency have stayed within baseline since 09:39 UTC."}
    ]
  })
});
