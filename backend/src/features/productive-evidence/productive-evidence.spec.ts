import { audioActivity } from "./audio-activity";
import { measureResponse, vocabularyIndex } from "./productive-evidence";
import { taskSpec, ProductiveTask } from "./aptis-task-specs-v1";

const index = vocabularyIndex([
  ["apple", "apple", 1],
  ["apples", "apple", 1],
  ["adjuvant", "adjuvant", 20],
]);
const measure = (text: string, prompt = "") =>
  measureResponse(prompt, text, index);

describe("local evidence, never a grade", () => {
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
  it("does not treat copied grammar as learner evidence", () => {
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
