import {records} from "./record.js";

function append(parent, tag, text = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

const container = document.querySelector("#records");
for (const record of Object.values(records)) {
  const card = append(container, "article");
  card.id = record.record;
  append(card, "h2", record.record + " · " + record.key);
  const facts = append(card, "dl");
  for (const [label, value] of [
    ["Vendor status", record.status], ["First observed", record.start], ["Reported impact", record.impact],
    ["Last update", record.updated], ["Recovery evidence", record.verification ?? "No verification window published"]
  ]) {
    append(facts, "dt", label);
    append(facts, "dd", value);
  }
  append(card, "h3", "Updates");
  const updates = append(card, "ol");
  for (const {at, text} of record.updates) {
    const item = append(updates, "li");
    append(item, "time", at);
    item.append(" " + text);
  }
}
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
