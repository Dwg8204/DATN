import { practiceBudget, reserveSkillTest } from "./cycle-fixed-days";
import { PlanCandidate } from "./rule-plan";

const papers: Extract<PlanCandidate, { activityType: "TEST" }>[] = [
  {
    candidateId: "r",
    testId: "reading",
    component: "READING",
    activityType: "TEST",
    scope: "FULL_SKILL",
    purpose: "PRACTICE",
    title: "Reading",
  },
  {
    candidateId: "w",
    testId: "writing",
    component: "WRITING",
    activityType: "TEST",
    scope: "FULL_SKILL",
    purpose: "PRACTICE",
    title: "Writing",
  },
];
const start = "2026-12-07",
  end = "2026-12-13";
describe("Phân bổ hai bước", () => {
  it("dành ngày 4 cho bài full đúng kỹ năng đã chọn", () => {
    expect(
      reserveSkillTest([], papers, "WRITING", start, start, end, 14),
    ).toMatchObject({
      scheduledOn: "2026-12-10",
      testId: "writing",
      reason: "SKILL_TEST",
    });
  });
  it("không dành suất full kỹ năng khi tuần có Full Test", () => {
    expect(
      reserveSkillTest(
        [
          {
            activityType: "TEST",
            reason: "FULL_TEST",
            scheduledOn: start,
            sortOrder: 0,
            targetCount: 1,
            component: "FULL_TEST",
            testId: "ft",
          },
        ],
        papers,
        "READING",
        start,
        start,
        end,
        14,
      ),
    ).toBeNull();
  });
  it("để suất duy nhất cho Part ưu tiên", () => {
    expect(
      reserveSkillTest([], papers, "READING", start, start, end, 1),
    ).toBeNull();
    expect(practiceBudget(1)).toEqual({ focus: 1, maintenance: 0, review: 0 });
  });
  it("chia 13 suất còn lại sau khi dành 1 suất cho full kỹ năng", () => {
    expect(practiceBudget(13)).toEqual({ focus: 8, maintenance: 3, review: 2 });
  });
});
