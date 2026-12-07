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
    const digest = createHash("sha256").update(JSON.stringify(data)).digest("hex");
    if (digest !== expected) throw new Error("BNC_GRADING_RELEASE_MISMATCH");
    cached = vocabularyIndex(data.entries);
  }
  return cached;
}
const rules: [string, RegExp][] = [
  ["Present perfect", /(?<!\/MD |will |\/TO )\b(?:have|has)\s+(?:\w+\/VBN)\b/],
  ["Present continuous", /\b(?:am|is|are)\s+\w+\/VBG/],
  ["Past continuous", /\b(?:was|were)\s+\w+\/VBG/],
  ["Past perfect", /\bhad\s+\w+\/VBN/],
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
    /\w+\/NN\w* (?:which\/WDT|who\/WP) (?:i |we |they |he |she |you )?\w+\/VB[DPZ]/,
  ],
  ["Modals – should have/might have/etc", /(?:should|might)\/MD have \w+\/VBN/],
  ["Simple passive", /\b(?:is|are|was|were) \w+\/VBN/],
  [
    "Inversion with negative adverbials",
    /\b(?:never|rarely|seldom) (?:have|has|had|do|did) (?:i|we|they|he|she|you) \w+\/(?:VBN|VB)/,
  ],
];
function grammar(text: string) {
  const tagged = tagger.tagSentence(text);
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
  return rules
    .filter(([, rule]) => rule.test(stream))
    .map(([label]) => {
      const source = inventory.find(
        (item) => item.label.toLowerCase() === label.toLowerCase(),
      );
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
export function measureResponse(
  prompt: string,
  response: string,
  index = localVocabulary(),
) {
  const tokens = words(response),
    promptWords = words(prompt);
  const excluded = new Set<number>(),
    copied = new Set<number>();
  const spans: { kind: string; start: number; end: number; quote: string }[] =
    [];
  const add = (kind: string, i: number, n: number) => {
    const start = tokens[i].start,
      end = tokens[i + n - 1].end;
    spans.push({ kind, start, end, quote: response.slice(start, end) });
    for (let j = i; j < i + n; j++) excluded.add(j);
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
  const sentences = [...response.matchAll(/[^.!?\n]+[.!?]*/g)];
  const structures = sentences.flatMap((m) => {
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
    return clean.flatMap((s) => grammar(s.trim()));
  });
  return {
    wordCount: writingWordCount(response),
    finiteVerbCandidate: tags.some((t) =>
      ["VBP", "VBZ", "VBD", "MD"].includes(t.pos),
    ),
    spans,
    copiedWords: copied.size,
    excludedWords: excluded.size,
    structures,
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
