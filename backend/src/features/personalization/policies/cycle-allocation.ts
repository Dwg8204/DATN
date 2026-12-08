import { cyclePolicy } from "../../../config/personalization-dynamic";
import { CycleDecision } from "./checkpoint-selection";
import { Measurement } from "./cycle-measurement";

// focusSkills is ordered by distance from the target by the decision policy.
export function selectSkillTest(
  decision: CycleDecision,
  measurement: Measurement,
  week: number,
) {
  const focus = decision.focusSkills.map((skill) => skill.component);
  const incomplete = focus.find((component) =>
    measurement.skills.some(
      (skill) =>
        skill.component === component &&
        (skill.status === "PARTIAL" || skill.status === "STALE"),
    ),
  );
  if (incomplete) return incomplete;

  const oldest = measurement.parts
    .filter(
      (part) =>
        decision.maintenanceSkills.includes(part.component) &&
        part.carriedFromWeek !== null &&
        measurement.week - part.carriedFromWeek >= cyclePolicy.maxCarryCycles,
    )
    .sort((a, b) => a.carriedFromWeek! - b.carriedFromWeek!)[0];
  if (oldest) return oldest.component;
  return focus[(week - 1) % focus.length] ?? null;
}

export function practiceMode(
  component: Measurement["parts"][number]["component"],
  part: number,
  current: Measurement,
  previous: Measurement | undefined,
  previousDecision: CycleDecision | undefined,
): Pick<
  CycleDecision["focusParts"][number],
  "mode" | "reason" | "unchangedCycles"
> {
  const earlier = previousDecision?.focusParts.find(
    (p) => p.component === component && p.part === part,
  );
  if (!earlier)
    return { mode: "STANDARD", reason: "FIRST_FOCUS" };
  const latest = current.parts.find(
    (p) => p.component === component && p.part === part,
  );
  if (!latest || latest.carriedFromWeek !== null) {
    return {
      mode: earlier.mode,
      unchangedCycles: earlier.unchangedCycles ?? 0,
      reason: "NO_NEW_DATA",
    };
  }
  const before = previous?.parts.find(
    (p) => p.component === component && p.part === part,
  );
  if (!before)
    return {
      mode: earlier.mode,
      reason: "NO_PREVIOUS_PART",
    };
  if (latest.ratio > before.ratio)
    return { mode: "STANDARD", reason: "PART_IMPROVED" };
  const unchangedCycles = (earlier.unchangedCycles ?? 0) + 1;
  const reason =
    unchangedCycles >= cyclePolicy.unchangedCycles.suggestGoalReview
      ? "REVIEW_GOAL"
      : "PART_NOT_IMPROVED";
  return { mode: "SCAFFOLD", unchangedCycles, reason };
}
