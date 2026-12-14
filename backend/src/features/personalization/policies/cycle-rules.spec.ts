import { cycleSkillPriority } from "./cycle-skill-priority";
import { checkpointParts, CycleDecision } from "./checkpoint-selection";
import { Measurement } from "./cycle-measurement";
import { selectSkillTest } from "./cycle-allocation";
import { decideCycle } from "./cycle-decision";
import { cycleWeekPlan } from "./cycle-week-plan";
import { PlanCandidate } from "./rule-plan";

const base: Measurement = {
  version: "cycle-measure-v1",
  week: 4,
  measuredAt: "2026-12-10T00:00:00.000Z",
  skills: [],
  parts: [],
};
type Component = Measurement["skills"][number]["component"];
function skill(
  component: Component,
  score50: number | null,
): Measurement["skills"][number] {
  return {
    component,
    score50,
    cefr: null,
    status: score50 === null ? "PARTIAL" : "FULL",
    deltaPrev: null,
    deltaBaseline: null,
    trendPrev: null,
    trendBaseline: null,
    scoringVersion: null,
  };
}
function part(
  component: Component,
  n: number,
  ratio: number,
): Measurement["parts"][number] {
  return {
    component,
    part: n,
    ratio,
    earned: ratio * 5,
    possible: 5,
    items: 1,
    answered: 1,
    weight: 5,
    margin: null,
    carriedFromWeek: null,
    scoringVersion: null,
    hasLanguage: true,
    sources: { PRACTICE: 1 },
  };
}
const sample: Measurement = {
  ...base,
  skills: [
    skill("GRAMMAR_VOCAB", 2),
    skill("WRITING", null),
    skill("READING", 28),
    skill("LISTENING", 27),
  ],
  parts: [
    part("WRITING", 3, 0.4),
    part("READING", 1, 0.9),
    part("READING", 3, 0.6),
    part("READING", 4, 0.2),
  ],
};
it("ưu tiên khoảng cách /50 trước, chỉ dùng task dưới 3 khi còn suất", () => {
  expect(
    cycleSkillPriority(sample, "B2").focusSkills.map((s) => s.component),
  ).toEqual(["READING", "LISTENING"]);
  const highListening = {
    ...sample,
    skills: sample.skills.map((s) =>
      s.component === "LISTENING" ? skill("LISTENING", 40) : s,
    ),
  };
  expect(
    cycleSkillPriority(highListening, "B2").focusSkills.map((s) => s.component),
  ).toEqual(["READING", "WRITING"]);
  expect(
    cycleSkillPriority(highListening, "B2").focusSkills.map((s) => s.reason),
  ).toEqual(["BELOW_TARGET", "PARTIAL_LOW_TASK"]);
  expect(cycleSkillPriority(highListening, "B2").maintenanceSkills).toEqual([
    "GRAMMAR_VOCAB",
    "LISTENING",
  ]);
});
it("chọn Part vươn lên và giữ Part yếu nhất khi Part kế trên đã mạnh hơn", () => {
  const current = { ...sample, skills: [skill("READING", 22)] };
  const decide = (m: Measurement) =>
    decideCycle(m, "B1", new Date(base.measuredAt)).focusParts[0].part;
  expect(decide(current)).toBe(4);
  expect(
    decide({
      ...current,
      parts: [
        ...current.parts.filter((p) => p.part !== 4),
        part("READING", 4, 0.8),
      ],
    }),
  ).toBe(3);
});
const decision: CycleDecision = {
  version: "cycle-rules-v1",
  decidedAt: base.measuredAt,
  basedOnWeek: 4,
  focusSkills: [
    { component: "READING", reason: "ưu tiên" },
    { component: "WRITING", reason: "ưu tiên" },
  ],
  focusParts: [
    { component: "READING", part: 4, mode: "STANDARD", reason: "ưu tiên" },
  ],
  maintenanceSkills: ["LISTENING"],
};
it("ba bậc chọn full kỹ năng và luân phiên khi có hai ưu tiên", () => {
  const oldPart = { ...part("LISTENING", 3, 0.8), carriedFromWeek: 1 };
  expect(selectSkillTest(decision, { ...sample, parts: [oldPart] }, 5)).toBe(
    "WRITING",
  );
  const complete = {
    ...base,
    skills: [skill("READING", 30), skill("WRITING", 32)],
    parts: [oldPart],
  };
  expect(selectSkillTest(decision, complete, 5)).toBe("LISTENING");
  expect(selectSkillTest(decision, { ...complete, parts: [] }, 5)).toBe(
    "READING",
  );
  expect(selectSkillTest(decision, { ...complete, parts: [] }, 6)).toBe(
    "WRITING",
  );
});
it("mini-test bỏ Part đã đo trong bài full kỹ năng", () => {
  expect(
    checkpointParts(decision, 5, new Set(["READING:4"])),
  ).not.toContainEqual(
    expect.objectContaining({ component: "READING", part: 4 }),
  );
});
it("bài chiến lược, Part dễ và Part ưu tiên xuất hiện theo thứ tự ngày", () => {
  const focus = {
    ...decision,
    focusParts: [{ ...decision.focusParts[0], mode: "SCAFFOLD" as const }],
  };
  const papers: PlanCandidate[] = [3, 4, 4, 4].map((n, i) => ({
    candidateId: String(i),
    testId: String(i),
    title: "Đọc",
    activityType: "TEST",
    purpose: "PRACTICE",
    component: "READING",
    scope: "PART",
    partNumber: n,
  }));
  papers.push({
    candidateId: "lesson",
    activityType: "TOPIC_REVIEW",
    topicId: "topic",
    topicName: "Đọc",
    testId: "",
    component: "READING",
    partNumber: 4,
    purpose: "PRACTICE",
    title: "Chiến lược đọc",
    lessonChunkId: "chunk",
  });
  const schedule = cycleWeekPlan(
    papers,
    focus,
    sample,
    5,
    "2026-12-07",
    "2026-12-07",
    "2026-12-13",
    2,
    14,
  );
  expect(schedule.slice(0, 3).map((i) => i.reason)).toEqual([
    "SCAFFOLD_LESSON",
    "SCAFFOLD_PRACTICE",
    "FOCUS_PART",
  ]);
});

it("Listening Part 1 trong tầm ngay từ A1 và ở A2", () => {
  const current = {
    ...base,
    skills: [skill("LISTENING", 3)],
    parts: [part("LISTENING", 1, 0.4)],
  };
  for (const target of ["A1", "A2"] as const)
    expect(
      decideCycle(current, target, new Date(base.measuredAt)).focusParts.map(
        (p) => p.part,
      ),
    ).toEqual([1]);
});

it("tuần Full Test và ngân sách một bài qua hàm sinh lộ trình", () => {
  const usual: PlanCandidate[] = [
    {
      activityType: "TEST",
      scope: "FULL_SKILL",
      purpose: "PRACTICE",
      candidateId: "w",
      testId: "w",
      component: "WRITING",
      title: "Viết",
    },
    {
      activityType: "TEST",
      scope: "PART",
      purpose: "PRACTICE",
      candidateId: "p",
      testId: "p",
      partNumber: 4,
      component: "READING",
      title: "Đọc",
    },
  ];
  const build = (pool: PlanCandidate[], budget: number) =>
    cycleWeekPlan(
      pool,
      decision,
      sample,
      5,
      "2026-12-07",
      "2026-12-07",
      "2026-12-13",
      2,
      budget,
    );
  expect(build(usual, 1).map((i) => i.reason)).toEqual(["FOCUS_PART"]);
  const full = build(
    [
      ...usual,
      {
        activityType: "TEST",
        purpose: "EXAM",
        candidateId: "ft",
        testId: "ft",
        component: "FULL_TEST",
        title: "Thi đầy đủ",
      },
    ],
    14,
  );
  expect(full.filter((i) => i.reason === "FULL_TEST")).toHaveLength(1);
  expect(full.some((i) => i.reason === "SKILL_TEST")).toBe(false);
  expect(
    full.filter((i) => i.scheduledOn === full[0].scheduledOn),
  ).toHaveLength(1);
});
it("chọn đề mới trước rồi chọn đề cũ nhất khi hết đề mới", () => {
  const papers: PlanCandidate[] = [3, 1, 2, 0].map((n) => ({
    activityType: "TEST",
    scope: "PART",
    purpose: "PRACTICE",
    candidateId: String(n),
    testId: String(n),
    partNumber: 4,
    component: "READING",
    title: "Đọc",
    lastSubmitted: n ? new Date(2026, 10, n) : null,
  }));
  const items = cycleWeekPlan(
    papers,
    decision,
    sample,
    5,
    "2026-12-07",
    "2026-12-07",
    "2026-12-13",
    2,
    14,
  );
  expect(items.map((i) => i.activityType === "TEST" && i.testId)).toEqual([
    "0",
    "1",
    "2",
    "3",
  ]);
  expect(items.map((i) => i.reason)).toEqual([
    "FOCUS_PART",
    "REUSED",
    "REUSED",
    "REUSED",
  ]);
});
