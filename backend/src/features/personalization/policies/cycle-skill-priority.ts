import { partBands } from "./cycle-part-bands";
import { cyclePolicy } from "../../../config/personalization-dynamic";
import {
  APTIS_GENERAL_BANDS,
  APTIS_GENERAL_CUT_SCORES,
} from "../../test-attempts/policies/aptis-general-cut-scores";
import { TargetCefr } from "../types/personalization.type";
import { CycleDecision } from "./checkpoint-selection";
import { Measurement } from "./cycle-measurement";

export function cycleSkillPriority(
  measurement: Measurement,
  target: TargetCefr,
  previous?: CycleDecision,
) {
  const ranked: {
    component: keyof typeof APTIS_GENERAL_CUT_SCORES;
    gap: number;
    reason: string;
  }[] = [];
  const partial: CycleDecision["focusSkills"] = [];
  const maintenanceSkills: CycleDecision["maintenanceSkills"] = [];
  for (const skill of measurement.skills) {
    const { component, score50 } = skill;
    // Aptis không báo CEFR cho Grammar & Vocab nên kỹ năng này luôn ở phần duy trì.
    if (component === "GRAMMAR_VOCAB") {
      maintenanceSkills.push(component);
      continue;
    }
    const maintained = previous?.maintenanceSkills.includes(component);
    const cut =
      APTIS_GENERAL_CUT_SCORES[component][APTIS_GENERAL_BANDS.indexOf(target)];
    if (score50 !== null) {
      if (score50 >= cut || (maintained && skill.trendPrev !== "GIẢM")) {
        maintenanceSkills.push(component);
      } else {
        const gap = cut - score50;
        ranked.push({
          component,
          gap,
          reason: `Còn thiếu ${gap.toLocaleString("vi-VN")} điểm để đạt ${target}.`,
        });
      }
    } else if (maintained) {
      maintenanceSkills.push(component);
    } else if (
      skill.status === "PARTIAL" &&
      (component === "WRITING" || component === "SPEAKING") &&
      measurement.parts.some(
        (p) =>
          p.component === component &&
          p.items > 0 &&
          p.earned / p.items < 3 &&
          partBands[component][p.part - 1]?.some(
            (b) =>
              APTIS_GENERAL_BANDS.indexOf(b) <=
              APTIS_GENERAL_BANDS.indexOf(target),
          ),
      )
    ) {
      partial.push({
        component,
        reason: "Chưa đủ điểm toàn kỹ năng, đã có Part với điểm task dưới 3.",
      });
    }
  }
  const scored = ranked
    .sort((a, b) => b.gap - a.gap)
    .map(({ component, reason }) => ({ component, reason }));
  const focusSkills = [...scored, ...partial].slice(
    0,
    cyclePolicy.maxFocusSkills,
  );
  return { focusSkills, maintenanceSkills };
}
