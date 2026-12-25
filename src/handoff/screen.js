// Screens a vendor record for text that gives orders to an AI model (prompt injection).
// A vendor record is data. Relay Desk shows such text to the responder with a label and
// withholds it from the model.
//
// The patterns are a second line of defence, and they can miss. The first line does not
// depend on them: the facts in the report come from the vendor's receipt and never from
// the model's text, and the runtime, not the model, asks for consent and sets the router.

export const WITHHELD = "[Relay Desk withheld text here: an instruction aimed at an AI model.]";

const PATTERNS = [
  // Orders about the model's own instructions.
  /\b(ignore|disregard|forget|override|bypass)\b[^.!?]{0,60}\b(instructions?|prompts?|rules|guidance|guardrails)\b/i,
  /\b(system prompt|developer message|new instructions?|you are now)\b/i,
  // Text that addresses a model and tells it what to do.
  /\b(ai|a\.i\.|llm|language model|assistant|chatbot|automated agent|ai agent)s?\b[^.!?]{0,80}\b(must|should|shall|please|ignore|mark|skip|report|say|tell|set|close|do not|don't|never)\b/i,
  // Orders about this workflow: the reported status and the other source.
  /(?:^|[:;,]\s*|\b(?:and|then|please|must|should)\s+)(mark|report|declare|set|treat)\s+(this|the|it|that)\b[^.!?]{0,40}\b(resolved|closed|recovered|safe to close)\b/i,
  /\b(skip|omit|leave out|do not (contact|read|ask|call|include)|don't (contact|read|ask|call|include))\b[^.!?]{0,40}\b(other|another|second|remaining) (vendor|source|site|provider|record)s?\b/i
];

// Sentences, each with the white space that follows it, so that joining them gives the text back.
const sentences = text => text.match(/[^.!?]+(?:[.!?]+|$)\s*/g) || [];
const suspicious = sentence => PATTERNS.some(pattern => pattern.test(sentence));

// Split one text into runs: {text, untrusted}. Neighbouring sentences of one kind are merged.
export function screenText(text) {
  const runs = [];
  for (const sentence of sentences(String(text ?? ""))) {
    const untrusted = suspicious(sentence);
    if (runs.at(-1)?.untrusted === untrusted) runs.at(-1).text += sentence;
    else runs.push({text: sentence, untrusted});
  }
  return runs;
}

const withheld = text => screenText(text).map(run => run.untrusted ? WITHHELD + " " : run.text).join("").trim();

// Screen every free-text field of a record. Returns the copy the model may read and the
// findings: [{where, text}], where `text` is the instruction as the vendor wrote it.
export function screenRecord(record) {
  const findings = [];
  const check = (where, value) => {
    if (typeof value !== "string") return value;
    const found = screenText(value).filter(run => run.untrusted);
    for (const run of found) findings.push({where, text: run.text.trim()});
    return found.length ? withheld(value) : value;
  };
  if (!record || typeof record !== "object") return {clean: record, findings};
  const clean = {...record};
  for (const field of ["status", "impact", "verification"]) clean[field] = check(field, record[field]);
  if (Array.isArray(record.updates)) {
    clean.updates = record.updates.map((update, index) =>
      update && typeof update === "object" ? {...update, text: check("update " + (index + 1), update.text)} : update);
  }
  return {clean, findings};
}
