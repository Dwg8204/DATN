import { audioActivity } from "./audio-activity";
import { grammarEvidenceLevel, majorityCopied, measureResponse, vocabularyIndex } from "./productive-evidence";
import { taskSpec, ProductiveTask } from "./aptis-task-specs-v1";

const index = vocabularyIndex([
  ["apple", "apple", 1],
  ["apples", "apple", 1],
  ["adjuvant", "adjuvant", 20],
]);
const measure = (text: string, prompt = "") =>
  measureResponse(prompt, text, index);

describe("local evidence, never a grade", () => {
  it.each([
    ["Past perfect", "I felt worried because I had never done this before.", "I had never enough time."],
    ["Verb + ing/infinitive: like/want-would like", "I like listening to music.", "It looks like running water."],
    ["Verb + ing/infinitive: like/want-would like", "I would like to grow vegetables.", "I would like some vegetables."],
    ["Connecting words expressing cause and effect, contrast etc.", "The first picture is about work while the second picture is about travel.", "I listened while they played."],
    ["Zero and 1st conditional", "I believe that if everyone works together we can make our world greener.", "I wonder if everyone works together."],
  ])("recognises %s in context: %s", (label, positive, negative) => {
    expect(measure(positive).structures.map(s => s.label)).toContain(label);
    expect(measure(negative).structures.map(s => s.label)).not.toContain(label);
  });
  it("clips overlapping template and prompt spans to the selected quote, counting shared characters once", () => {
    const overlap = [{start: 3, end: 8}, {start: 5, end: 8}];
    expect(majorityCopied("abcde fghij", 3, overlap)).toBe(false);
    expect(majorityCopied("abcde fghi", 3, overlap)).toBe(true);
    expect(majorityCopied("original", 9, overlap)).toBe(false);
  });
  it("uses the lowest inventory level at A2 and B1, and the B2 entry at B2", () => {
    expect(grammarEvidenceLevel("Present continuous", 1, true)).toBe(0);
    expect(grammarEvidenceLevel("Past simple", 2, true)).toBe(0);
    expect(grammarEvidenceLevel("Past perfect", 3, true)).toBe(3);
    expect(grammarEvidenceLevel("Past perfect", 3, false)).toBeUndefined();
  });
  it("measures each response independently, including blank answers", () => {
    expect(measure("").vocabulary.eligible).toBe(0);
    expect(measure("I have two apples.").wordCount).toBe(4);
    expect(measure("A blue bag").finiteVerbCandidate).toBe(false);
    expect(measure("She reads books.").finiteVerbCandidate).toBe(true);
  });
  it("merges overlapping copied four-grams and keeps exact character offsets", () => {
    const r = measure(
      "Please describe your favourite weekend activity. I read novels.",
      "Describe your favourite weekend activity.",
    );
    expect(r.copiedWords).toBe(5);
    expect(r.spans[0]).toMatchObject({
      start: 7,
      quote: "describe your favourite weekend activity",
    });
  });
  it("marks formal, informal, avoidance, and a near-match separately", () => {
    expect(
      measure("Dear Sir or Madam. Bye for now.").spans.map((s) => s.kind),
    ).toEqual(["formal", "informal"]);
    expect(
      measure("I am sorry but I don't know how to answer this question.")
        .spans[0].kind,
    ).toBe("avoidance");
    expect(
      measure(
        "I have spoken to other club members and they have the same ideas.",
      ).spans[0].kind,
    ).toBe("formula");
    expect(measure("I can't stay.").contractions).toEqual(["can't"]);
  });
  it("profiles family members, proper names, prompt words and off-list tokens separately", () => {
    const r = measure("Mary eats apples and adjuvant.", "and");
    expect(r.vocabulary.eligible).toBe(3);
    expect(r.vocabulary.counts[0]).toBe(1);
    expect(r.vocabulary.counts[19]).toBe(1);
    expect(r.vocabulary.offList).toBe(1);
  });
  it.each([
    ["I have written to him.", "Present perfect", "A2"],
    ["She had been waiting.", "Past perfect continuous", "B2"],
    ["The book which I read was old.", "Relative clauses", "B2"],
    ["They will have been waiting.", "Future perfect continuous", "B2"],
  ])(
    "returns the earliest attested poster level for %s",
    (sentence, label, level) => {
      expect(measure(sentence).structures).toContainEqual(
        expect.objectContaining({ label, level, quote: sentence }),
      );
    },
  );
  it("recognises a poster A1 example and separates modal perfect from present perfect", () => {
    expect(
      measure("I am looking for a new job.").structures.map((x) => x.level),
    ).toContain("A1");
    expect(
      measure("I should have known.").structures.map((x) => x.label),
    ).toEqual(["Modals – should have/might have/etc"]);
    expect(
      measure("Never have we written so often.").structures.map((x) => x.level),
    ).toContain("C1");
  });
  // Poster Language Work examples are supplemented by minimal pairs for syntax not exemplified there.
  it.each([
    [
      "Relative clauses",
      "The centre, which my friend recommended, is nearby.",
      "Which centre did my friend recommend?",
    ],
    [
      "Relative clauses",
      "The centre which my friend recommended is nearby.",
      "I went to that centre.",
    ],
    [
      "Relative clauses",
      "The manager whose team won is here.",
      "Whose team won?",
    ],
    ["Passives", "The library has been closed.", "The library has been quiet."],
    [
      "Passives",
      "The award will be announced tomorrow.",
      "She will announce it tomorrow.",
    ],
    ["Passives", "A bridge is being built.", "They are building a bridge."],
    [
      "Past perfect",
      "They had already paid by the time I asked for the bill.",
      "They had enough money.",
    ],
    [
      "Zero and 1st conditional",
      "If I stay in the sun I get a headache.",
      "I wonder if I get a headache.",
    ],
    [
      "Zero and 1st conditional",
      "If she studies, she will pass.",
      "Will she study?",
    ],
    [
      "Conditionals, 2nd and 3rd",
      "If I won the lottery I’d buy a big house in the countryside.",
      "I won the lottery.",
    ],
    [
      "Conditionals, 2nd and 3rd",
      "I would have told Jim, if I had seen him.",
      "I would have told Jim.",
    ],
    [
      "Mixed conditionals",
      "If I had studied harder, I’d be at university now.",
      "I studied harder at university.",
    ],
    ["Wish", "I wish today wasn’t Monday.", "I wish you luck."],
    [
      "Wish/if only regrets",
      "I wish I’d studied a bit harder.",
      "I wish I had a car.",
    ],
    [
      "Modals of deduction and speculation",
      "He might have been hurt.",
      "He might have a ticket.",
    ],
    [
      "Modals – can’t have, needn’t have",
      "He can’t have lost them again.",
      "He can’t have a ticket.",
    ],
    [
      "Would expressing habits, in the past",
      "My grandmother used to live by the seaside and we would go there every Easter.",
      "I would like a house by the sea.",
    ],
    [
      "Reported speech",
      "He asked if she wanted to go home.",
      "He asked for a ticket.",
    ],
    [
      "Connecting words expressing cause and effect, contrast etc.",
      "Although I was very young at the time, I remember what happened quite clearly.",
      "I remember the time clearly.",
    ],
    [
      "Inversion with negative adverbials",
      "Rarely did we see him.",
      "We rarely saw him.",
    ],
  ])("recognises %s in context: %s", (label, positive, negative) => {
    expect(measure(positive).structures.map((s) => s.label)).toContain(label);
    expect(measure(negative).structures.map((s) => s.label)).not.toContain(
      label,
    );
  });
  it("does not treat copied grammar as learner evidence", () => {
    expect(measure("We used to swim.").pastHabitQuotes).toEqual(["We used to swim."]);
    expect(measure("We are used to swimming.").pastHabitQuotes).toEqual([]);
    expect(
      measure("She had been waiting.", "She had been waiting.").structures,
    ).toHaveLength(0);
  });
  it("measures PCM activity separately from elapsed time, including partial frames", () => {
    const pcm = new Float32Array(410);
    pcm.fill(0.25, 200);
    expect(audioActivity(pcm, 1000)).toEqual({
      durationSeconds: 0.41,
      activeSeconds: 0.21,
    });
    expect(() => audioActivity(pcm, 0)).toThrow();
    expect(() => audioActivity(Float32Array.of(NaN), 16000)).toThrow();
  });
  it.each(["W1", "W2", "W3", "W4", "S1", "S2", "S3", "S4"] as ProductiveTask[])(
    "provides one matching Appendix H scale and relevant codes for %s",
    (task) => {
      const s = taskSpec(task);
      expect(s.scale).toContain("Areas assessed:");
      expect(s.areas).toMatch(/task fulfilment/i);
      expect(s.issues.includes("S3_NO_COMPARISON")).toBe(task === "S3");
      expect(s.issues.includes("W4_SAME_REGISTER")).toBe(task === "W4");
    },
  );
});
