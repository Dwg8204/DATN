import { decideCycle } from "./cycle-decision";
import { cycleWeekPlan } from "./cycle-week-plan";
import { PlanCandidate } from "./rule-plan";
import { CycleDecision } from "./checkpoint-selection";
import { addDays } from "./calendar";
import { CycleAttempt, Measurement, measureCycle } from "./cycle-measurement";

type Step = "STANDARD" | "SCAFFOLD" | "MAINTENANCE";
type Scenario = {
  name: string;
  scores: number[];
  expected: Step[];
  noEvidence?: number;
};
const cases: Scenario[] = [
  {
    name: "Tiến bộ đều",
    scores: [22, 25, 30, 38],
    expected: ["STANDARD", "STANDARD", "STANDARD", "MAINTENANCE"],
  },
  {
    name: "Đứng yên",
    scores: [28, 28, 28, 28],
    expected: ["STANDARD", "SCAFFOLD", "SCAFFOLD", "SCAFFOLD"],
  },
  {
    name: "Tụt điểm",
    scores: [42, 37, 29, 23],
    expected: ["MAINTENANCE", "MAINTENANCE", "STANDARD", "SCAFFOLD"],
  },
  {
    name: "Bỏ mini-test, tuần 3 thiếu dữ liệu Part",
    scores: [26, 26, 26, 30],
    noEvidence: 3,
    expected: ["STANDARD", "SCAFFOLD", "SCAFFOLD", "STANDARD"],
  },
  {
    name: "Đạt mục tiêu sớm",
    scores: [37, 40, 42, 44],
    expected: ["STANDARD", "MAINTENANCE", "MAINTENANCE", "MAINTENANCE"],
  },
];
it.each(cases)("$name qua bốn tuần", ({ scores, expected, noEvidence }) => {
  let previous: Measurement | undefined, decision: CycleDecision | undefined;
  const actual: Step[] = [];
  scores.forEach((score, index) => {
    const week = index + 1,
      startsOn = addDays("2026-11-02", index * 7);
    const start = new Date(startsOn + "T00:00:00Z"),
      nextWeek = addDays(startsOn, 7);
    const end = new Date(nextWeek + "T00:00:00Z");
    const attempts: CycleAttempt[] = [1, 2, 3, 4].flatMap((partNumber) => {
      if (partNumber === 4 && week === noEvidence) return [];
      const correct = score + (partNumber === 4 ? -3 : 1);
      return [
        {
          component: "READING",
          submittedAt: new Date(end.getTime() - 86400000),
          status: "SUBMITTED",
          reused: false,
          source: partNumber === 4 ? "CHECKPOINT" : "PRACTICE",
          result: {
            schemaVersion: 1,
            method: "OBJECTIVE",
            score: correct,
            maxScore: 50,
            counts: { correct, incorrect: 50 - correct, skipped: 0 },
            parts: [{ partNumber, score: correct, maxScore: 50 }],
            items: Array.from({ length: 50 }, (_, i) => ({
              key: `p${partNumber}:q${i + 1}`,
              partNumber,
              outcome: i < correct ? "CORRECT" : "INCORRECT",
              score: Number(i < correct),
              maxScore: 1,
            })),
          },
        },
      ];
    });
    const measured = measureCycle(attempts, {
      start,
      end,
      measuredAt: end,
      week,
      previous,
    });
    expect(
      measured.skills.find((s) => s.component === "READING")?.score50,
    ).toBeCloseTo(score);
    if (week === noEvidence)
      expect(measured.parts.find((p) => p.part === 4)?.carriedFromWeek).toBe(
        week - 1,
      );
    decision = decideCycle(
      measured,
      "B2",
      new Date(measured.measuredAt),
      previous,
      decision,
    );
    const pool: PlanCandidate[] = Array.from({ length: 14 }, (_, i) => ({
      candidateId: String(i),
      testId: String(i),
      scope: "PART",
      partNumber: 4,
      component: "READING",
      activityType: "TEST",
      purpose: "PRACTICE",
      title: "Bài luyện Reading",
    }));
    pool.push({
      candidateId: "full",
      testId: "full",
      scope: "FULL_SKILL",
      component: "READING",
      activityType: "TEST",
      purpose: "PRACTICE",
      title: "Bài đầy đủ",
    });
    const items = cycleWeekPlan(
      pool,
      decision,
      measured,
      week + 1,
      nextWeek,
      nextWeek,
      addDays(nextWeek, 6),
      2,
      14,
    );
    const focus = decision.focusParts[0];
    actual.push(focus ? focus.mode : "MAINTENANCE");
    expect(items.some((i) => i.reason === "FOCUS_PART")).toBe(!!focus);
    if (focus)
      expect(
        items
          .filter((i) => i.scheduledOn === addDays(nextWeek, 3))
          .map((i) => i.reason),
      ).toEqual(["SKILL_TEST"]);
    previous = measured;
  });
  expect(actual).toEqual(expected);
});
