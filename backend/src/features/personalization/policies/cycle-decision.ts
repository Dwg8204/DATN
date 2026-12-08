import { APTIS_GENERAL_BANDS } from "../../test-attempts/policies/aptis-general-cut-scores";
import { TargetCefr } from "../types/personalization.type";
import { CycleDecision, readCycleDecision } from "./checkpoint-selection";
import { practiceMode } from "./cycle-allocation";
import { Measurement } from "./cycle-measurement";
import { cycleSkillPriority } from "./cycle-skill-priority";

import { partBands } from "./cycle-part-bands";

export function decideCycle(
  current: Measurement,
  target: TargetCefr,
  now: Date,
  previous?: Measurement,
  earlier?: CycleDecision,
): CycleDecision {
  const priority = cycleSkillPriority(current, target, earlier);
  const targetIndex = APTIS_GENERAL_BANDS.indexOf(target);
  const focusParts: CycleDecision["focusParts"] = [];
  for (const { component } of priority.focusSkills) {
    if (component === "GRAMMAR_VOCAB") continue;
    const bands = partBands[component];
    const parts = current.parts
      .filter((p) => p.component === component && bands[p.part - 1])
      .sort((a, b) => a.ratio - b.ratio || a.part - b.part);
    const within = parts.filter((p) =>
      bands[p.part - 1].some(
        (b) => APTIS_GENERAL_BANDS.indexOf(b) <= targetIndex,
      ),
    );
    const above = parts.find((p) =>
      bands[p.part - 1].every(
        (b) => APTIS_GENERAL_BANDS.indexOf(b) === targetIndex + 1,
      ),
    );
    const productive = component === "WRITING" || component === "SPEAKING";
    const weakTasks = productive
      ? within
          .filter((p) => p.items > 0 && p.earned / p.items < 3)
          .sort(
            (a, b) =>
              a.earned / a.items - b.earned / b.items || a.part - b.part,
          )
      : [];
    const weakest = weakTasks[0] ?? within[0];
    if (!weakest) continue;
    const selected =
      !weakTasks.length && above && within.every((p) => p.ratio > above.ratio)
        ? above
        : weakest;
    focusParts.push({
      component,
      part: selected.part,
      ...practiceMode(component, selected.part, current, previous, earlier),
    });
  }
  return readCycleDecision({
    version: "cycle-rules-v1",
    decidedAt: now.toISOString(),
    basedOnWeek: current.week,
    ...priority,
    focusParts,
  });
}
