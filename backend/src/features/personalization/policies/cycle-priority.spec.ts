import { decideCycle } from "./cycle-decision";
import { cycleWeekPlan } from "./cycle-week-plan";
import { PlanCandidate } from "./rule-plan";
import { CycleDecision } from "./checkpoint-selection";
import { Measurement, cycleTrend } from "./cycle-measurement";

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
      delta = index ? score - scores[index - 1] : null;
    const measured: Measurement = {
      version: "cycle-measure-v1",
      measuredAt: new Date(Date.UTC(2026, 10, week * 7)).toISOString(),
      week,
      skills: [
        {
          component: "READING",
          status: "FULL",
          score50: score,
          cefr: score >= 38 ? "B2" : "B1",
          trendPrev: cycleTrend("READING", delta),
          deltaPrev: delta,
          deltaBaseline: null,
          trendBaseline: null,
          scoringVersion: null,
        },
      ],
      parts: [
        {
          component: "READING",
          part: 4,
          ratio: score / 50,
          earned: score,
          possible: 50,
          items: 50,
          answered: 50,
          weight: 50,
          margin: null,
          sources: { PRACTICE: 50 },
          carriedFromWeek: week === noEvidence ? week - 1 : null,
          scoringVersion: null,
          hasLanguage: false,
        },
      ],
    };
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
      week,
      "2026-12-07",
      "2026-12-07",
      "2026-12-13",
      2,
      14,
    );
    const focus = decision.focusParts[0];
    actual.push(focus ? focus.mode : "MAINTENANCE");
    expect(items.some((i) => i.reason === "FOCUS_PART")).toBe(!!focus);
    if (focus)
      expect(
        items
          .filter((i) => i.scheduledOn === "2026-12-10")
          .map((i) => i.reason),
      ).toEqual(["SKILL_TEST"]);
    previous = measured;
  });
  expect(actual).toEqual(expected);
});
