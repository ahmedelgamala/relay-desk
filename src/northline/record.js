// Synthetic incident records for a simulated vendor. All times are UTC.
const source = "@@NORTHLINE@@/#";

export const records = Object.freeze({
  "PAY-203": Object.freeze({
    name: "Northline Edge",
    key: "PAY-203",
    record: "NE-8421",
    source: source + "NE-8421",
    status: "Mitigated",
    start: "2026-12-09 14:09 UTC",
    impact: "Elevated HTTP 502 responses on checkout API routes served from eu-central",
    updated: "2026-12-09 14:31 UTC",
    verification: "14:28–14:31 UTC, edge probes to checkout routes within baseline",
    updates: [
      {at: "2026-12-09 14:13 UTC", text: "Investigating. 502 rate on eu-central checkout routes is above the alert threshold."},
      {at: "2026-12-09 14:22 UTC", text: "Identified. An origin connection pool in eu-central is exhausted. Traffic is being shifted to the standby pool."},
      {at: "2026-12-09 14:31 UTC", text: "Mitigated. Edge probes are within baseline. We do not monitor payment callbacks behind the origin."}
    ]
  }),
  "FUL-417": Object.freeze({
    name: "Northline Edge",
    key: "FUL-417",
    record: "NE-8460",
    source: source + "NE-8460",
    status: "Resolved",
    start: "2026-12-11 09:14 UTC",
    impact: "Intermittent timeouts on order dispatch webhooks leaving eu-central",
    updated: "2026-12-11 09:46 UTC",
    verification: "09:38–09:44 UTC, webhook delivery success rate within baseline",
    updates: [
      {at: "2026-12-11 09:19 UTC", text: "Investigating. Some outbound webhooks from eu-central exceed the 10-second delivery limit."},
      {at: "2026-12-11 09:31 UTC", text: "Fix applied. A faulty egress node was removed from rotation. Timed-out webhooks are being retried."},
      {at: "2026-12-11 09:46 UTC", text: "Resolved. Delivery success rate has stayed within baseline since 09:38 UTC."}
    ]
  })
});
