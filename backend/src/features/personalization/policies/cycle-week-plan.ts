import { partBands } from "./cycle-part-bands";
import { APTIS_GENERAL_BANDS } from "../../test-attempts/policies/aptis-general-cut-scores";
import { cyclePolicy } from "../../../config/personalization-dynamic";
import {
  CreatePlanItemInput,
  StudyPlanItemRow,
} from "../types/personalization.type";
import { addDays, dayNumber } from "./calendar";
import { checkpointParts, CycleDecision } from "./checkpoint-selection";
import { selectSkillTest } from "./cycle-allocation";
import { practiceBudget, reserveSkillTest } from "./cycle-fixed-days";
import { Measurement } from "./cycle-measurement";
import type { PlanCandidate } from "./rule-plan";

export function cycleWeekPlan(
  candidates: PlanCandidate[],
  decision: CycleDecision,
  measurement: Measurement,
  week: number,
  startsOn: string,
  from: string,
  end: string,
  pace: number,
  remaining: number,
  frozen: StudyPlanItemRow[] = [],
) {
  const days = dayNumber(end) - dayNumber(from) + 1;
  const budget = Math.max(0, Math.min(remaining, Math.floor(days * pace)));
  const items: CreatePlanItemInput[] = [];
  const papers = candidates
    .filter(
      (c): c is Extract<PlanCandidate, { activityType: "TEST" }> =>
        c.activityType === "TEST" && c.purpose !== "PLACEMENT",
    )
    .sort(
      (a, b) =>
        Number(!!a.lastSubmitted) - Number(!!b.lastSubmitted) ||
        (a.lastSubmitted?.getTime() ?? 0) - (b.lastSubmitted?.getTime() ?? 0),
    );
  const full = papers.find((p) => p.component === "FULL_TEST");
  const frozenDays = new Set(frozen.map((i) => i.scheduled_on));
  const previouslyFixed = frozen.some(
    (i) => i.reason === "FULL_TEST" || i.reason === "SKILL_TEST",
  );
  const firstOpen = Array.from({ length: days }, (_, i) =>
    addDays(from, i),
  ).find((day) => !frozenDays.has(day));
  let spent = 0;
  if (full && firstOpen && !previouslyFixed && budget >= 5) {
    items.push({
      activityType: "TEST",
      component: "FULL_TEST",
      reason: "FULL_TEST",
      testId: full.testId,
      targetCount: 1,
      sortOrder: 0,
      scheduledOn: firstOpen,
    });
    spent = 5;
  }
  const fixed =
    previouslyFixed ||
    frozenDays.has(addDays(startsOn, cyclePolicy.skillTest.day - 1))
      ? null
      : reserveSkillTest(
          items,
          papers.filter((p) => p.scope === "FULL_SKILL"),
          selectSkillTest(decision, measurement, week),
          startsOn,
          from,
          end,
          budget,
        );
  if (fixed) {
    items.push(fixed);
    spent += cyclePolicy.skillTest.budgetCost;
  }
  const reservedDays = new Set(items.map((i) => i.scheduledOn));
  const openDays = Array.from({ length: days }, (_, i) =>
    addDays(from, i),
  ).filter((day) => !reservedDays.has(day) && !frozenDays.has(day));
  const checkpointCount = checkpointParts(decision, week, new Set()).length;
  const dayCapacity = openDays.map((day) =>
    day === addDays(startsOn, 6) ? Math.max(0, 3 - checkpointCount) : 3,
  );
  const capacity = dayCapacity.reduce((a, b) => a + b, 0);
  const occupied = new Map<string, number>();
  const used = new Set(frozen.map((i) => i.test_id));
  const shares = practiceBudget(budget - spent);
  const ordinary: CreatePlanItemInput[] = [];
  function addPart(
    component: string,
    part: number | undefined,
    reason: string,
  ) {
    const paper = papers.find(
      (p) =>
        p.scope === "PART" &&
        p.component === component &&
        (part === undefined || p.partNumber === part) &&
        !used.has(p.testId),
    );
    if (!paper) return;
    used.add(paper.testId);
    const item: CreatePlanItemInput = {
      activityType: "TEST",
      component: paper.component,
      partNumber: paper.partNumber,
      testId: paper.testId,
      reason: paper.lastSubmitted ? "REUSED" : reason,
      targetCount: 1,
      scheduledOn: from,
      sortOrder: 0,
      ...(paper.retrieval && { retrieval: paper.retrieval }),
    };
    ordinary.push(item);
  }
  const focus = decision.focusParts;
  for (let i = 0; i < shares.focus && focus.length; i++) {
    const p = focus[i % focus.length];
    if (
      p.mode === "SCAFFOLD" &&
      p.component !== "GRAMMAR_VOCAB" &&
      i < focus.length &&
      shares.focus >= focus.length * 2
    ) {
      const lesson = candidates.find(
        (c) =>
          c.activityType === "TOPIC_REVIEW" &&
          c.lessonChunkId &&
          c.component === p.component &&
          c.partNumber === p.part,
      );
      if (
        lesson?.activityType === "TOPIC_REVIEW" &&
        lesson.lessonChunkId &&
        ordinary.length + 2 < shares.focus
      ) {
        ordinary.push({
          activityType: "TOPIC_REVIEW",
          component: p.component,
          partNumber: p.part,
          topicId: lesson.topicId,
          targetCount: 1,
          reason: "SCAFFOLD_LESSON",
          scheduledOn: from,
          sortOrder: 0,
          retrieval: {
            tier: 3,
            matchCount: 0,
            matchedTopics: [],
            lesson: {
              version: "cycle-lesson-v1",
              chunkId: lesson.lessonChunkId,
              title: lesson.title,
            },
          },
        });
      }
      const bands = partBands[p.component];
      const level = APTIS_GENERAL_BANDS.indexOf(bands[p.part - 1][0]);
      const easier = bands.findIndex((row) =>
        row.every((b) => APTIS_GENERAL_BANDS.indexOf(b) === level - 1),
      );
      if (easier >= 0 && ordinary.length + 1 < shares.focus)
        addPart(p.component, easier + 1, "SCAFFOLD_PRACTICE");
    }
    if (ordinary.length < shares.focus)
      addPart(p.component, p.part, "FOCUS_PART");
  }
  const maintenance = decision.maintenanceSkills;
  for (let i = 0; i < shares.maintenance && maintenance.length; i++) {
    const component = maintenance[(week - 1 + i) % maintenance.length];
    const parts = [
      ...new Set(
        papers
          .filter(
            (p) =>
              p.component === component && p.scope === "PART" && p.partNumber,
          )
          .map((p) => p.partNumber!),
      ),
    ].sort((a, b) => a - b);
    if (parts.length)
      addPart(
        component,
        parts[(week - 1 + Math.floor(i / maintenance.length)) % parts.length],
        "MAINTENANCE",
      );
  }
  const reviews = candidates.filter(
    (c) =>
      c.activityType === "VOCAB_REVIEW" || c.activityType === "MISTAKE_REVIEW",
  );
  for (const review of reviews.slice(0, shares.review)) {
    const item: CreatePlanItemInput =
      review.activityType === "VOCAB_REVIEW"
        ? {
            activityType: "VOCAB_REVIEW",
            targetCount: review.targetCount,
            reason: "VOCAB_REVIEW",
            scheduledOn: from,
            sortOrder: 0,
          }
        : {
            activityType: "MISTAKE_REVIEW",
            sourceAttemptId: review.sourceAttemptId,
            questionKeys: review.questionKeys,
            component: review.component,
            targetCount: 1,
            reason: "RECENT_MISTAKES",
            scheduledOn: from,
            sortOrder: 0,
          };
    ordinary.push(item);
  }
  const slots: string[] = [];
  for (let round = 0; round < 3 && slots.length < ordinary.length; round++) {
    for (let i = 0; i < openDays.length && slots.length < ordinary.length; i++)
      if (dayCapacity[i] > round) slots.push(openDays[i]);
  }
  slots.sort();
  ordinary.slice(0, capacity).forEach((item, index) => {
    const day = slots[index],
      sortOrder = occupied.get(day) ?? 0;
    occupied.set(day, sortOrder + 1);
    items.push({ ...item, scheduledOn: day, sortOrder });
  });
  return items;
}
