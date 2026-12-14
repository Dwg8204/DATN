import { taskDescriptors } from "../../test-attempts/policies/aptis-productive-scale";
import { ObjectiveGraderService } from "../../test-attempts/assessments/objective-grader.service";
import {
  Answers,
  AssessableItem,
} from "../../test-attempts/types/attempt.type";
import {
  cycleTrend,
  measureCycle,
  CycleAttempt,
  readMeasurement,
} from "./cycle-measurement";

const start = new Date("2026-12-01T00:00:00Z");
const end = new Date("2026-12-08T00:00:00Z");
const window = { start, end, measuredAt: end, week: 1 };
function reading() {
  const items: AssessableItem[] = [],
    answers: Answers = {};
  for (const [index, count] of [5, 10, 7, 7].entries()) {
    for (let i = 0; i < count; i++) {
      const key = "p" + (index + 1) + ":q" + i;
      items.push({
        key,
        kind: "CHOICE",
        partNumber: index + 1,
        correctOptionId: "1",
        points: 1,
      });
      answers[key] = { kind: "CHOICE", optionId: i % 2 ? "1" : "0" };
    }
  }
  const result = new ObjectiveGraderService().grade(items, answers, "READING");
  const attempt: CycleAttempt = {
    component: "READING",
    submittedAt: start,
    status: "SUBMITTED",
    source: "FULL_SKILL",
    reused: false,
    result,
  };
  return { result, attempt };
}
it("reconstructs the existing Reading grade even with fractional Part 3 credit", () => {
  const { attempt, result } = reading();
  const m = measureCycle([attempt], window);
  expect(m.skills.find((s) => s.component === "READING")).toMatchObject({
    score50: (50 * result.score!) / result.maxScore!,
    status: "FULL",
  });
  expect(() => readMeasurement({ ...m, version: "other" })).toThrow();
});
it("excludes revealed questions, reused papers and submissions outside the week", () => {
  const { attempt, result } = reading();
  result.assistance = { revealedKeys: ["p1:q1"] };
  const m = measureCycle(
    [attempt, { ...attempt, reused: true }, { ...attempt, submittedAt: end }],
    window,
  );
  expect(m.parts[0]).toMatchObject({ items: 4, earned: 1, possible: 4 });
});
it("keeps the original carry week and withholds trends once stale", () => {
  const first = measureCycle([reading().attempt], window);
  const fourth = measureCycle([], { ...window, week: 4, previous: first });
  expect(fourth.parts[0].carriedFromWeek).toBe(1);
  expect(fourth.skills.find((s) => s.component === "READING")?.status).toBe(
    "FULL",
  );
  const fifth = measureCycle([], { ...window, week: 5, previous: fourth });
  expect(fifth.skills.find((s) => s.component === "READING")).toMatchObject({
    status: "STALE",
    trendPrev: null,
  });
  expect(fifth.skills.find((s) => s.component === "WRITING")).toMatchObject({
    status: "PARTIAL",
    score50: null,
  });
});
it.each([
  ["READING", 4.03],
  ["LISTENING", 3.83],
  ["GRAMMAR_VOCAB", 2.97],
  ["SPEAKING", 3.7],
  ["WRITING", 2],
] as const)("%s uses strict SEM boundaries", (skill, sem) => {
  const threshold = Math.sqrt(2) * sem;
  expect(cycleTrend(skill, threshold)).toBe("GIỮ");
  expect(cycleTrend(skill, -threshold)).toBe("GIỮ");
  expect(cycleTrend(skill, threshold + 0.00001)).toBe("TĂNG");
  expect(cycleTrend(skill, -threshold - 0.00001)).toBe("GIẢM");
});

it("discards only the assisted productive Part and combines language evidence from valid ratings", () => {
  const productive = (
    hasLanguage: boolean,
    version = "grading-v2",
  ): CycleAttempt => {
    const { attempt, result } = reading();
    return {
      ...attempt,
      component: "SPEAKING",
      result: {
        ...result,
        method: "AI",
        speaking: {
          provider: "LLM",
          version,
          assessedAt: start.toISOString(),
          averagePercentage: 0,
          criteria: {
            grammarVocabulary: 0,
            pronunciation: 0,
            fluency: 0,
            taskFulfillment: 0,
          },
          taskRatings: ([1, 2, 3, 4] as const).map((partNumber) => ({
            partNumber,
            taskRating: 0,
            ratingDescriptorLevel: taskDescriptors("SPEAKING", partNumber)[0],
            hasLanguage,
          })),
        },
      },
    };
  };
  const first = productive(false),
    second = productive(true);
  second.result!.assistance = { revealedKeys: ["p2:q0"] };
  const m = measureCycle([first, second], window);
  expect(m.parts.find((p) => p.part === 1)).toMatchObject({
    items: 2,
    hasLanguage: true,
  });
  expect(m.parts.find((p) => p.part === 2)).toMatchObject({
    items: 1,
    hasLanguage: false,
  });
  expect(m.skills.find((s) => s.component === "SPEAKING")?.status).toBe("FULL");
  const next = productive(true, "grading-v3");
  next.result!.parts = next.result!.parts.filter((p) => p.partNumber === 2);
  const changed = measureCycle([next], { ...window, week: 2, previous: m });
  expect(changed.parts).toHaveLength(1);
  expect(changed.skills.find((s) => s.component === "SPEAKING")).toMatchObject({
    status: "PARTIAL",
    deltaPrev: null,
  });
});

it("keeps all valid samples of the selected scoring version", () => {
  const { attempt, result } = reading();
  const withRelease = (version: string): CycleAttempt => ({
    ...attempt,
    component: "SPEAKING",
    result: {
      ...result,
      method: "AI",
      speaking: {
        version,
        provider: "LLM",
        assessedAt: start.toISOString(),
        averagePercentage: 0,
        criteria: {
          grammarVocabulary: 0,
          pronunciation: 0,
          fluency: 0,
          taskFulfillment: 0,
        },
        taskRatings: [
          {
            partNumber: 2,
            taskRating: 3,
            hasLanguage: true,
            ratingDescriptorLevel: "B1.1",
          },
        ],
      },
    },
  });
  const measured = measureCycle(["a", "b", "a"].map(withRelease), window);
  expect(measured.parts).toHaveLength(1);
  expect(measured.parts[0]).toMatchObject({
    items: 2,
    scoringVersion: "a",
    earned: 6,
  });
});
