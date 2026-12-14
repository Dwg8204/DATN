import { sentenceMatches } from "./sentence-matches";
import { writingWordCount } from "../writing-assessment/services/writing-input-builder.service";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";

type Tagged = { value: string; normal: string; pos: string; lemma?: string };
const createTagger: () => { tagSentence(text: string): Tagged[] } =
  createRequire(__filename)("wink-pos-tagger");
const tagger = createTagger();
const resource = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve(__dirname, "../../../resources/productive-evidence", name),
      "utf8",
    ),
  );

const templates: { kind: string; phrase: string }[] =
  resource("templates.json");
const inventory: { page: number; level: string; label: string }[] = resource(
  "core-inventory.json",
);
const words = (text: string) =>
  [...text.matchAll(/[A-Za-z]+(?:['’][A-Za-z]+)*/g)].map((m) => ({
    text: m[0],
    key: m[0].toLowerCase().replace(/’/g, "'"),
    start: m.index!,
    end: m.index! + m[0].length,
  }));
type Word = ReturnType<typeof words>[number];
type Entry = [string, string, number];
export function vocabularyIndex(rows: Entry[]) {
  const index = new Map<string, { family: string; band: number }>();
  for (const [form, family, band] of rows)
    if (!index.has(form)) index.set(form, { family, band });
  return index;
}
let cached: ReturnType<typeof vocabularyIndex> | undefined;
export function localVocabulary() {
  if (!cached) {
    const data = resource("bnc-local.json");
    const expected = resource("grading-v2.lock.json").bnc.sha256;
    const digest = createHash("sha256")
      .update(JSON.stringify(data))
      .digest("hex");
    if (digest !== expected) throw new Error("BNC_GRADING_RELEASE_MISMATCH");
    cached = vocabularyIndex(data.entries);
  }
  return cached;
}
const bands = ["A1", "A2", "B1", "B2", "C1", "C2"];
const byLabel = new Map<string, typeof inventory>();
for (const row of inventory) {
  const key = row.label.toLowerCase();
  const rows = byLabel.get(key) ?? [];
  rows.push(row);
  byLabel.set(key, rows);
}

export function grammarEvidenceLevel(
  label: string,
  target: number,
  verified: boolean,
) {
  const rows = byLabel.get(label.trim().toLowerCase());
  if (!rows) return undefined;
  const ranks = rows.map((row) => bands.indexOf(row.level));
  const rank =
    target === bands.indexOf("B2") && ranks.some((r) => r >= target)
      ? Math.min(...ranks.filter((r) => r >= target))
      : Math.min(...ranks);
  return rank < target || verified ? rank : undefined;
}
const rules: [string, RegExp][] = [
  [
    "Present perfect",
    /(?<!\/MD |will |\/TO )\b(?:have|has)\s+(?:\w+\/RB\w* )*(?:\w+\/VBN)\b/,
  ],
  ["Modals: can/can’t/could/couldn’t", /\b(?:can|could)\/MD (?:\w+\/RB )*(?:\w+\/VB\b|be\b|do\b)/],
  ["Modals – should", /\bshould\/MD (?:\w+\/RB )*(?:\w+\/VB\b|be\b|do\b)/],
  ["Verb + ing/infinitive: like/want-would like", /\b(?:i|we|you|they|he|she) (?:would\/MD )?(?:likes?|wants?)\/\w+ to\/TO (?:\w+\/VB\b|be\b|do\b)|\b(?:i|we|you|they|he|she) likes?\/\w+ \w+\/VBG\b/],
  ["Present simple", /\b(?:(?:i|you|we|they) \w+\/VBP|(?:he|she|it\/PRP) \w+\/VBZ)\b/],
  ["Past simple", /\b(?:i|you|we|they|he|she|it\/PRP) \w+\/VBD\b/],
  ["Present continuous", /\b(?:am|is|are)\s+\w+\/VBG/],
  ["Past continuous", /\b(?:was|were)\s+\w+\/VBG/],
  ["Past perfect", /\bhad (?:(?:never|rarely|seldom|\w+\/RB\w*) )*(?:\w+\/VBN|had\b)/],
  ["Future continuous", /\bwill be \w+\/VBG/],
  [
    "Present perfect continuous",
    /(?<!\/MD |will |\/TO )\b(?:have|has) been \w+\/VBG/,
  ],
  ["Past perfect continuous", /\bhad been \w+\/VBG/],
  ["Future perfect", /\bwill have \w+\/VBN/],
  ["Future perfect continuous", /\bwill have been \w+\/VBG/],
  [
    "Relative clauses",
    /\w+\/NN\w* (?:,\/, )?(?:which\/WDT|who\/WP|that\/(?:IN|WDT)|whose\/WP\$) (?:(?:i|we|they|he|she|you|[\w'-]+\/(?:DT|PRP\$?|JJ\w*|NN\w*)) ){0,5}(?:[\w'-]+\/VB[DPZ]|was|were|is|are|has|had)\b/,
  ],
  ["Modals – should have/might have/etc", /(?:should|might)\/MD have \w+\/VBN/],
  // Locative relative with an explicit subject and finite modal, or a zero
  // object relative bounded by its own subject, past verb and main copula.
  ["Relative clauses", /\w+\/NN\w* where\/\w+ (?:i|we|they|you|he|she) (?:can|could)\/MD \w+\/VB\b|\w+\/NN\w* (?:i|we|they|you|he|she) \w+\/VBD (?:was|were|is|are)\b/],
  ["Simple passive", /\b(?:is|are|was|were) (?:\w+\/RB\w* )*\w+\/VBN/],
  [
    "Passives",
    /\b(?:been|being\/VBG|will be|(?:can|must|might|should|could)\/MD be) (?:\w+\/RB\w* )*\w+\/VBN/,
  ],
  [
    "Modals of deduction and speculation",
    /\b(?:must|might)\/MD have (?:been|\w+\/VBN)/,
  ],
  [
    "Modals – can’t have, needn’t have",
    /\b(?:ca\/MD|need\/\w+) n't\/RB have \w+\/VBN/,
  ],
  [
    "Reported speech",
    /\b(?:said|thought|reported|asked|told)\/VBD (?:\w+\/PRP )?(?:that|if)\/IN (?:[\w'/,$-]+ ){1,5}(?:was|were|had|could\/MD|might\/MD|\w+\/VBD)\b/,
  ],
  [
    "Inversion with negative adverbials",
    /(?:^|,\/, )(?:never|rarely|seldom|not\/RB only\/RB) (?:have|has|had|do|did) (?:i|we|they|he|she|you) \w+\/(?:VBN|VBP?)\b/,
  ],
];
function grammar(text: string) {
  const plain = text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\b(i|we|they|he|she|you)\x27d (?=\w+(?:ed|en)\b)/g, "$1 had ");
  const tagged = tagger.tagSentence(plain);
  // Keep auxiliaries literal; lexical verbs carry their Penn tags.
  const stream = tagged
    .map((t) =>
      /^(have|has|had|be|been|am|is|are|was|were|will|do|did|i|we|they|he|she|you|never|rarely|seldom)$/.test(
        t.normal,
      )
        ? t.normal
        : t.normal + "/" + t.pos,
    )
    .join(" ");
  const labels = new Set(
    rules.filter(([, rule]) => rule.test(stream)).map(([label]) => label),
  );
  if (
    /\b(?:wish(?:es)?|if only)\s+(?:i|we|he|she|they|you|today|it)\s+(?:had|could|would|were|was|\w+ed)(?:n\x27t)?\b/.test(
      plain,
    )
  ) {
    labels.add("Wish");
    if (/\bhad (?:\w+\/RB )*(?:been|\w+\/VBN)\b/.test(stream))
      labels.add("Wish/if only regrets");
  }
  if (
    /\b(?:the first [\w -]+? (?:is|was|shows)|some people (?:may|prefer|want))\b[^.!?;]+\bwhile (?:the second [\w -]+? (?:is|was|shows)|others (?:may|prefer|want))\b/.test(plain) ||
    /\bbecause\/IN (?:they|we|i|you|he|she) (?:can|could|may|might)\/MD \w+\/VB\b/.test(stream) ||
    /\bso (?:much|many|few|little)\b[^.!?;]+\bthat\b/.test(plain) ||
    /\b(?:although|because)\b.+\b(?:was|were|is|are|\w+\/VB[DPZ])\b/.test(
      stream,
    ) ||
    /\b(?:despite|in spite of)\s+(?:the|my|his|her|our|its|their|a)\s+\w+|\bso \w+\/JJ that\/IN\b/.test(
      plain + " " + stream,
    )
  )
    labels.add("Connecting words expressing cause and effect, contrast etc.");
  if (
    /\bused to\b.+\bwould\b/.test(plain) ||
    /\b(?:when i was|as a child|in those days)\b.+\bwould\b/.test(plain)
  )
    labels.add("Would expressing habits, in the past");
  // Compare the condition and its consequence, including sentences with the if-clause last.
  const conditionalText = plain.replace(/^.*?\b(?:believe|think) that (?=if )/, "");
  const clauses =
    /^if (.+?),\s*(.+)$/.exec(conditionalText) ??
    /^if (.+?\s+\S+)\s+((?:i|he|she|we|you|they|it)\b.+)$/.exec(conditionalText);
  const reversed =
    /\b(?:wonder(?:s|ed)?|ask(?:s|ed)?|know|knew|see|check)\b[^,]* if\b/.test(
      plain,
    )
      ? null
      : /^(.+?)\s+if (.+)$/.exec(plain);
  const condition = clauses?.[1] ?? reversed?.[2];
  const result = clauses?.[2] ?? reversed?.[1];
  if (condition && result) {
    // The tagger analyses third-person verbs more reliably after a personal pronoun.
    const conditionTags = tagger.tagSentence(condition.replace(/^(?:everyone|someone|everybody|somebody)\b/i, "he"));
    const resultTags = tagger.tagSentence(result);
    const past = conditionTags.some((t) => t.pos === "VBD");
    const perfect =
      /(?:\bhad|'d)\s+(?:\w+ly\s+)?\w+/.test(condition) &&
      conditionTags.some((t) => t.pos === "VBN" || /ed$/.test(t.normal));
    const modal = /(?:\bwould|\bcould|'d)\s/.test(result);
    const modalPerfect = /(?:\bwould|\bcould|'d) have\b/.test(result);
    if ((past || perfect) && modal)
      labels.add(
        perfect !== modalPerfect
          ? "Mixed conditionals"
          : "Conditionals, 2nd and 3rd",
      );
    else if (
      conditionTags.some((t) => ["VBZ", "VBP"].includes(t.pos)) &&
      resultTags.some((t, i) => ["VBZ", "VBP"].includes(t.pos) ||
        (["will", "can"].includes(t.normal) && resultTags[i + 1]?.pos === "VB"))
    )
      labels.add("Zero and 1st conditional");
  }
  return [...labels].map((label) => {
    const source = byLabel.get(label.toLowerCase())?.[0];
    if (!source) throw Error("Missing grammar reference: " + label);
    return { ...source, quote: text };
  });
}
function windowKey(tokens: Word[], start: number, length: number) {
  return tokens
    .slice(start, start + length)
    .map((t) => t.key)
    .join(" ");
}
function memorised(tokens: Word[], start: number, reference: string[]) {
  // One substituted word is allowed in a long phrase. Short greetings must match exactly.
  if (start + reference.length > tokens.length) return false;
  let differences = 0;
  for (let j = 0; j < reference.length; j++)
    if (tokens[start + j].key !== reference[j]) differences++;
  return differences <= (reference.length >= 8 ? 1 : 0);
}
const patterns = templates.map((t) => ({
  ...t,
  keys: words(t.phrase).map((w) => w.key),
}));
type Span = { start: number; end: number };
export function majorityCopied(quote: string, start: number, spans: Span[]) {
  if (!spans.length) return false;
  let total = 0, covered = 0;
  for (const word of words(quote)) {
    total += word.end - word.start;
    for (let i = word.start; i < word.end; i++) {
      if (spans.some(s => s.start <= start + i && start + i < s.end)) covered++;
    }
  }
  return total === 0 || covered * 2 > total;
}
export function partTemplateSignals(rows: { tokenCount: number; avoidanceWords: number; excludedWords: number }[]) {
  const count = rows.reduce((n, row) => n + row.tokenCount, 0);
  return {
    avoidanceOnly: count > 0 && rows.reduce((n,row) => n + row.avoidanceWords, 0) === count,
    templateHeavy: rows.reduce((n,row) => n + row.excludedWords, 0) * 2 > count,
  };
}
export function measureResponse(
  prompt: string,
  response: string,
  index = localVocabulary(),
) {
  const tokens = words(response),
    promptWords = words(prompt);
  const avoidance = new Set<number>();
  const excluded = new Set<number>(),
    copied = new Set<number>();
  const spans: { kind: string; start: number; end: number; quote: string }[] =
    [];
  const add = (kind: string, i: number, n: number) => {
    const start = tokens[i].start,
      end = tokens[i + n - 1].end;
    spans.push({ kind, start, end, quote: response.slice(start, end) });
    for (let j = i; j < i + n; j++) {
      excluded.add(j);
      if (kind === "avoidance") avoidance.add(j);
    }
  };
  const grams = new Set<string>();
  for (let i = 0; i + 4 <= promptWords.length; i++)
    grams.add(windowKey(promptWords, i, 4));
  for (let i = 0; i + 4 <= tokens.length; i++)
    if (grams.has(windowKey(tokens, i, 4)))
      for (let j = i; j < i + 4; j++) copied.add(j);
  for (let i = 0; i < tokens.length; i++) {
    if (copied.has(i) && !copied.has(i - 1)) {
      let end = i + 1;
      while (copied.has(end)) end++;
      add("prompt", i, end - i);
    }
    for (const p of patterns)
      if (memorised(tokens, i, p.keys)) add(p.kind, i, p.keys.length);
  }
  const tags = tagger.tagSentence(response);
  const names = new Set(
    tags.filter((t) => t.pos === "NNP" || t.pos === "NNPS").map((t) => t.value),
  );
  const lemmas = new Map(tags.map((t) => [t.normal, t.lemma]));
  const promptLexis = new Set(promptWords.map((w) => w.key));
  const counts = Array<number>(20).fill(0);
  let offList = 0,
    eligible = 0;
  tokens.forEach((w, i) => {
    if (excluded.has(i) || names.has(w.text) || promptLexis.has(w.key)) return;
    eligible++;
    const entry = index.get(w.key) ?? index.get(lemmas.get(w.key) ?? "");
    if (entry) counts[entry.band - 1]++;
    else offList++;
  });
  const sentences = [...sentenceMatches(response)];
  const authoredFragments = sentences.flatMap((m) => {
    const sentence = m[0];
    // Evaluate only contiguous learner-authored fragments; never join across a copied span.
    const end = m.index! + sentence.length;
    let cursor = m.index!;
    const clean: string[] = [];
    for (const span of spans
      .filter((s) => s.end > cursor && s.start < end)
      .sort((a, b) => a.start - b.start)) {
      if (cursor < span.start) clean.push(response.slice(cursor, span.start));
      cursor = Math.max(cursor, span.end);
    }
    if (cursor < end) clean.push(response.slice(cursor, end));
    return clean.map(s => s.trim()).filter(Boolean);
  });
  const structures = authoredFragments.flatMap(grammar);
  // The poster illustrates "used to" without assigning it a separate grammar row.
  // Report the observation without awarding the B2 descriptor for habitual "would".
  const pastHabitQuotes = authoredFragments.filter(fragment =>
    tagger.tagSentence(fragment).some((token, i, tokens) =>
      token.normal === "used" && tokens[i + 1]?.normal === "to" &&
      tokens[i + 2]?.pos === "VB" && /^(PRP|NN\w*)$/.test(tokens[i - 1]?.pos ?? "")
    )
  );
  return {
    wordCount: writingWordCount(response),
    finiteVerbCandidate: tags.some((t) =>
      ["VBP", "VBZ", "VBD", "MD"].includes(t.pos),
    ),
    spans,
    copiedWords: copied.size,
    excludedWords: excluded.size,
    tokenCount: tokens.length,
    avoidanceWords: avoidance.size,
    structures,
    pastHabitQuotes,
    contractions: tokens
      .filter((w) => /n't$|'(?:m|re|ve|ll|d|s)$/.test(w.key))
      .map((w) => w.text),
    vocabulary: {
      eligible,
      counts,
      percentages: counts.map((n) => (eligible ? (100 * n) / eligible : 0)),
      offList,
    },
  };
}
