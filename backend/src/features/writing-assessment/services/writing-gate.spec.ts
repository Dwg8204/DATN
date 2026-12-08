import { writingFixture } from "../testing/writing.fixture";
import { writingGate } from "./writing-gate";
import { writingEvidenceCatalog } from "./writing-evidence-ids";
import {
  taskSpec,
  ProductiveTask,
} from "../../productive-evidence/aptis-task-specs-v1";

function sample(number: number, response?: string) {
  const { input } = writingFixture(number);
  const part = input.parts[0];
  if (response) {
    for (const q of part.questions) q.response = response;
  }
  const catalog = writingEvidenceCatalog(input);
  const gate = writingGate(part);
  const questions = part.questions.map((q) => ({
    questionKey: q.questionKey,
    status: "ADEQUATE",
    onTopic: "YES",
    register: number === 4 ? "CONSISTENT" : "NA",
    evidenceIds: [q.questionKey + ":e0"],
  }));
  const evidence = {
    criterion: "GRAMMAR",
    descriptor: "Controlled structure",
    structure: "unlisted",
    evidenceId: questions[0].evidenceIds[0],
    accurate: "YES",
  };
  const observations = {
    language: "PRESENT",
    levelPlacement: "TARGET",
    sustained: "YES",
    targetCriteriaMet: "NO",
    exceededAreas: [],
    detectedIssues: [] as {
      code: string;
      questionKey: string;
      evidenceIds: string[];
      reason: string;
    }[],
    descriptorEvidence: [evidence],
    questionAdequacy: questions,
  };
  return {
    questions,
    observations,
    rate: () => gate.rate({ gate: observations }, catalog),
  };
}
describe("Writing server rules", () => {
  it.each([
    [4, "I like dogs.", "Present simple", 2, false],
    [
      4,
      "The manager that runs the club is helpful.",
      "Relative clauses",
      4,
      false,
    ],
    [4, "They had already paid.", "Past perfect", 4, false],
    [3, "I walked home.", "Past simple", 2, false],
    [4, "They arrived.", "Unlisted structure", 4, true],
  ] as const)(
    "checks W%i grammar evidence in %s",
    (part, text, label, score, review) => {
      const h = sample(part, text);
      h.observations.descriptorEvidence[0].structure = label;
      expect(h.rate()).toMatchObject({
        taskRating: score,
        reviewRequired: review,
      });
    },
  );
  it("resolves a quoted clause after a semicolon and a newline", () => {
    const h = sample(4, "We arrived;\nThey had already paid.");
    h.observations.descriptorEvidence[0].structure = "Past perfect";
    h.observations.descriptorEvidence[0].evidenceId =
      h.questions[0].questionKey + ":e1";
    expect(h.rate()).toMatchObject({ taskRating: 4, reviewRequired: false });
  });
  it.each([
    [0, 0],
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [5, 3],
  ])("counts %i intelligible W1 answers", (n, expected) => {
    const h = sample(1);
    h.questions.slice(n).forEach((q) => (q.status = "INADEQUATE"));
    expect(h.rate().taskRating).toBe(expected);
  });
  it.each([
    ["TARGET", "YES", 4],
    ["TARGET", "NO", 3],
    ["BELOW_TARGET", "YES", 2],
    ["BELOW_TARGET", "NO", 1],
    ["BELOW_LOWER", "YES", 0],
  ] as const)("places %s sustained %s", (placement, sustained, expected) => {
    const h = sample(2);
    Object.assign(h.observations, { levelPlacement: placement, sustained });
    expect(h.rate().taskRating).toBe(expected);
  });
  it("marks unknown grammar provisional, caps absent evidence and does not flag after a lower independent ceiling", () => {
    const h = sample(2);
    expect(h.rate().reviewRequired).toBe(true);
    h.questions[0].onTopic = "PARTIAL";
    expect(h.rate()).toMatchObject({ taskRating: 2, reviewRequired: false });
    h.questions[0].onTopic = "YES";
    h.observations.descriptorEvidence = [];
    expect(h.rate()).toMatchObject({ taskRating: 2, reviewRequired: false });
  });
  it.each([
    [1, 1],
    [2, 3],
    [3, 4],
  ])("caps W3 with %i fully topical replies", (count, score) => {
    const h = sample(3);
    h.questions.slice(count).forEach((q) => (q.onTopic = "PARTIAL"));
    expect(h.rate().taskRating).toBe(score);
  });
  it.each([
    ["CONSISTENT", "CONSISTENT", 4],
    ["CONSISTENT", "INCONSISTENT", 3],
    ["INCONSISTENT", "INCONSISTENT", 2],
    ["NO_AWARENESS", "NO_AWARENESS", 1],
  ] as const)("checks W4 register %s and %s", (first, second, score) => {
    const h = sample(4);
    h.questions[0].register = first;
    h.questions[1].register = second;
    expect(h.rate().taskRating).toBe(score);
  });
  it("rejects evidence from a different learner response", () => {
    const h = sample(3);
    h.questions[0].evidenceIds = h.questions[1].evidenceIds;
    expect(h.rate).toThrow();
  });
  for (const n of [1, 2, 3, 4]) {
    it.each(taskSpec(("W" + n) as ProductiveTask).issues)(
      "accepts documented W" + n + " issue %s",
      (code) => {
        const h = sample(n),
          q = h.questions[0];
        h.observations.detectedIssues.push({
          code,
          questionKey: q.questionKey,
          evidenceIds: q.evidenceIds,
          reason: "Kiểm tra câu trả lời.",
        });
        expect(h.rate().gate.detectedIssues[0].code).toBe(code);
      },
    );
  }
});

it("keeps verified independent grammar when a second citation is invalid", () => {
  const h = sample(2, "I have written to him.");
  h.observations.descriptorEvidence[0].structure = "Present perfect";
  h.observations.descriptorEvidence.push({
    ...h.observations.descriptorEvidence[0],
    evidenceId: "missing",
  });
  expect(h.rate()).toMatchObject({
    taskRating: 4,
    reviewRequired: false,
    flags: ["EVIDENCE_REJECTED"],
  });
});
it("caps recognised below-target grammar for the formal task", () => {
  const h = sample(4, "I have written to him.");
  h.observations.descriptorEvidence[0].structure = "Present perfect";
  expect(h.rate()).toMatchObject({ taskRating: 2, reviewRequired: false });
});
