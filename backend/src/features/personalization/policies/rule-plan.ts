import { SkillComponent } from "../../test-attempts/types/attempt.type";
import {
  CreatePlanItemInput,
  PlanRetrieval,
} from "../types/personalization.type";
import { addDays, dayNumber } from "./calendar";

export type PlanCandidate = {
  scope?: 'PART' | 'FULL_SKILL';
  lastSubmitted?: Date | null;
  lessonChunkId?: string;
  tier?: number;
  matchCount?: number;
  retrieval?: PlanRetrieval;
} & (
  | {
      candidateId: string;
      activityType: "TOPIC_REVIEW";
      topicId: string;
      topicName: string;
      testId: string;
      component: SkillComponent;
      partNumber?: number;
      purpose: string;
      title: string;
    }
  | {
      candidateId: string;
      activityType: "TEST";
      testId: string;
      component: SkillComponent | 'FULL_TEST';
      partNumber?: number;
      purpose: string;
      title: string;
    }
  | {
      candidateId: string;
      activityType: "VOCAB_REVIEW";
      targetCount: 10 | 20 | 30;
    }
  | {
      candidateId: string;
      activityType: "MISTAKE_REVIEW";
      sourceAttemptId: string;
      questionKeys: string[];
      component: SkillComponent;
    }
);

export { cycleWeekPlan } from "./cycle-week-plan";

export function buildRulePlan(
  candidates: PlanCandidate[],
  startsOn: string,
  endsOn: string,
  requiredPace: number,
  remainingTests: number,
): CreatePlanItemInput[] {
  const tests = candidates.filter(
    (item): item is Extract<PlanCandidate, { activityType: "TEST" }> =>
      item.activityType === "TEST" && item.purpose !== "PLACEMENT" && item.component !== "FULL_TEST",
  );
  const full = candidates.find((c):c is Extract<PlanCandidate,{activityType:"TEST"}> => c.activityType==="TEST" && c.component==="FULL_TEST");
  const placements = candidates.filter(
    (c): c is Extract<PlanCandidate, { activityType: "TEST" }> =>
      c.activityType === "TEST" && c.purpose === "PLACEMENT",
  );
  const weekLength = dayNumber(endsOn) - dayNumber(startsOn) + 1;
  const placementDays = placements.some(p => p.partNumber) ? placements.reduce<typeof placements[]>((days,p,i)=>{
    const day = i % Math.min(3,weekLength);
    if (days[day]?.length === 3) return days;
    (days[day] ??= []).push(p);
    return days;
  },[]) : placements.map(p=>[p]);
  const mistakes = candidates.filter(
    (
      item,
    ): item is Extract<PlanCandidate, { activityType: "MISTAKE_REVIEW" }> =>
      item.activityType === "MISTAKE_REVIEW",
  );
  const topics = candidates.filter(
    (item): item is Extract<PlanCandidate, { activityType: "TOPIC_REVIEW" }> =>
      item.activityType === "TOPIC_REVIEW",
  );
  const vocab = candidates
    .filter(
      (
        item,
      ): item is Extract<PlanCandidate, { activityType: "VOCAB_REVIEW" }> =>
        item.activityType === "VOCAB_REVIEW" && item.targetCount <= 20,
    )
    .sort((a, b) => b.targetCount - a.targetCount)[0];
  const skills = [...new Set(tests.map((item) => item.component))];
  const items: CreatePlanItemInput[] = [];
  const used = new Set<string>();
  const weekDays = dayNumber(endsOn) - dayNumber(startsOn) + 1;
  const weeklyBudget = Math.floor(requiredPace * weekDays);
  const reserveFullTest = Boolean(full && placementDays.length < weekDays && Math.min(weeklyBudget, remainingTests) >= placements.length + 5);
  let skillCursor = 0,
    left = reserveFullTest ? Math.min(remainingTests, weeklyBudget) : remainingTests,
    reviewCursor = 0;
  for (let day = 0; day <= dayNumber(endsOn) - dayNumber(startsOn); day++) {
    const scheduledOn = addDays(startsOn, day),
      daily: CreatePlanItemInput[] = [];
    const todayTests = new Set<string>();
    const pace =
      remainingTests === 0
        ? 1
        : Math.min(3, Math.max(0, Math.ceil(requiredPace)), left);
    const dayPlacements = placementDays[day] ?? [];
    const fullDay = full && reserveFullTest && day === placementDays.length && left >= 5;
    if (fullDay) {
      daily.push({activityType:"TEST",component:"FULL_TEST",testId:full.testId,targetCount:1,scheduledOn,sortOrder:0,reason:"FULL_TEST"});
      left-=5;
    }
    for (const placement of dayPlacements) {
      daily.push({
        activityType: "TEST",
        scheduledOn,
        sortOrder: daily.length,
        targetCount: 1,
        component: placement.component,
        ...(placement.partNumber && { partNumber: placement.partNumber }),
        testId: placement.testId,
        reason: "PLACEMENT",
      });
      left = Math.max(0, left - 1);
    }
    for (let slot = daily.length;  !fullDay && slot < pace; slot++) {
      if (tests.every((t) => used.has(t.testId))) used.clear();
      let test: Extract<PlanCandidate, { activityType: "TEST" }> | undefined;
      for (let offset = 0; offset < skills.length; offset++) {
        const skill = skills[(skillCursor + offset) % skills.length];
        test = tests.find(
          (t) =>
            t.component === skill &&
            !used.has(t.testId) &&
            !todayTests.has(t.testId),
        );
        if (test) {
          skillCursor = (skillCursor + offset + 1) % skills.length;
          break;
        }
      }
      // Never repeat a test within a day, even if the catalog is too small for the pace.
      if (!test) break;
      used.add(test.testId);
      todayTests.add(test.testId);
      daily.push({
        activityType: "TEST",
        scheduledOn,
        sortOrder: daily.length,
        targetCount: 1,
        component: test.component,
        partNumber: test.partNumber,
        testId: test.testId,
        reason:
          test.tier === 1
            ? "SIMILAR_QUESTIONS"
            : remainingTests === 0
              ? "BAND_PRACTICE"
              : "GOAL_PACE",
        ...(test.retrieval ? { retrieval: test.retrieval } : {}),
      });
      if (remainingTests > 0) left--;
    }
    if (!fullDay && daily.length < 3) {
      const review = mistakes[reviewCursor];
      if (review) {
        reviewCursor++;
        daily.push({
          activityType: "MISTAKE_REVIEW",
          scheduledOn,
          sortOrder: daily.length,
          targetCount: 1,
          sourceAttemptId: review.sourceAttemptId,
          questionKeys: review.questionKeys,
          component: review.component,
          reason: "RECENT_MISTAKES",
        });
      } else if (topics.length) {
        const topic = topics[day % topics.length];
        daily.push({
          activityType: "TOPIC_REVIEW",
          scheduledOn,
          sortOrder: daily.length,
          targetCount: 1,
          topicId: topic.topicId,
          testId: topic.testId,
          component: topic.component,
          partNumber: topic.partNumber,
          reason: "WEAK_TOPIC",
          ...(topic.retrieval ? { retrieval: topic.retrieval } : {}),
        });
      }
    }
    if (vocab && daily.length < 3)
      daily.push({
        activityType: "VOCAB_REVIEW",
        scheduledOn,
        sortOrder: daily.length,
        targetCount: vocab.targetCount,
        reason: "DAILY_VOCAB",
      });
    items.push(...daily);
  }
  return items;
}

export function availableOnUnfrozenDays(candidates:PlanCandidate[],frozen:ReadonlyArray<{component?:string|null}>){
 return frozen.some(item=>item.component==='FULL_TEST')? candidates.filter(candidate=>candidate.activityType!=='TEST'||candidate.component!=='FULL_TEST'):candidates;
}
