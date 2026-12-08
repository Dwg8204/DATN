import { cyclePolicy } from "../../../config/personalization-dynamic";
import { SkillComponent } from "../../test-attempts/types/attempt.type";
import { CreatePlanItemInput } from "../types/personalization.type";
import { addDays } from "./calendar";
import { PlanCandidate } from "./rule-plan";

type Paper = Extract<PlanCandidate, { activityType: "TEST" }>;
export function reserveSkillTest(
  items: readonly CreatePlanItemInput[],
  candidates: readonly Paper[],
  component: SkillComponent | null,
  startsOn: string,
  availableFrom: string,
  endsOn: string,
  budget: number,
): CreatePlanItemInput | null {
  const day = addDays(startsOn, cyclePolicy.skillTest.day - 1);
  if (
    budget <= cyclePolicy.skillTest.budgetCost ||
    day < availableFrom ||
    day > endsOn ||
    items.some(
      (item) => item.reason === "FULL_TEST" || item.scheduledOn === day,
    )
  )
    return null;
  const paper = candidates.find(
    (item) =>
      item.component === component &&
      item.purpose !== "PLACEMENT" &&
      item.scope === "FULL_SKILL",
  );
  if (!paper) return null;
  return {
    activityType: "TEST",
    reason: "SKILL_TEST",
    scheduledOn: day,
    sortOrder: 0,
    testId: paper.testId,
    ...(paper.lastSubmitted && { retrieval: {
      ...(paper.retrieval ?? {tier: 3 as const, matchCount:0, matchedTopics:[]}),
      reuse: {version:'cycle-reuse-v1' as const, status:'REUSED' as const},
    }}),
    component: paper.component,
    targetCount: 1,
  };
}

// Largest remainders preserve the weekly budget when its shares are fractional.
export function practiceBudget(remaining: number) {
  const weights = cyclePolicy.remainingBudget;
  const groups = ["focus", "maintenance", "review"] as const;
  const counts = { focus: 0, maintenance: 0, review: 0 };
  for (const group of groups)
    counts[group] = Math.floor(remaining * weights[group]);
  const unassigned =
    remaining - counts.focus - counts.maintenance - counts.review;
  const ordered = [...groups].sort(
    (a, b) =>
      remaining * weights[b] - counts[b] - (remaining * weights[a] - counts[a]),
  );
  for (const group of ordered.slice(0, unassigned)) counts[group]++;
  return counts;
}
