import * as Joi from "joi";
import { cyclePolicy } from "../../../config/personalization-dynamic";
import { ABILITY_SKILLS } from "../../ai-shared/ability-profile";
import { SkillComponent } from "../../test-attempts/types/attempt.type";

export interface TargetPart {
  component: SkillComponent;
  part: number;
}
export interface CycleDecision {
  version: "cycle-rules-v1";
  decidedAt: string;
  basedOnWeek: number;
  // reason là mã (BELOW_TARGET, PART_IMPROVED…) để giao diện dịch; bản ghi cũ có thể còn câu tiếng Việt.
  focusSkills: { component: SkillComponent; reason: string; gap?: number }[];
  focusParts: (TargetPart & {
    mode: "STANDARD" | "SCAFFOLD";
    unchangedCycles?: number;
    reason: string;
  })[];
  maintenanceSkills: SkillComponent[];
}
const skill = Joi.string()
  .valid(...ABILITY_SKILLS)
  .required();
const text = Joi.string().required();
const schema = Joi.object({
  version: Joi.string().valid("cycle-rules-v1").required(),
  decidedAt: Joi.string().isoDate().required(),
  basedOnWeek: Joi.number().integer().min(0).required(),
  focusSkills: Joi.array()
    .items(Joi.object({ component: skill, reason: text, gap: Joi.number() }))
    .unique("component")
    .required(),
  focusParts: Joi.array()
    .items(
      Joi.object({
        component: skill,
        part: Joi.number().integer().min(1).max(4).required(),
        unchangedCycles: Joi.number().integer().min(0),
        mode: Joi.string().valid("STANDARD", "SCAFFOLD").required(),
        reason: text,
      }),
    )
    .required(),
  maintenanceSkills: Joi.array().items(skill.optional()).unique().required(),
}).required();
export function readCycleDecision(value: unknown): CycleDecision {
  Joi.assert(value, schema, { convert: false });
  return value as CycleDecision;
}
const productive = (s: SkillComponent) => s === "WRITING" || s === "SPEAKING";
export function checkpointParts(
  decision: CycleDecision,
  week: number,
  measured: ReadonlySet<string>,
): TargetPart[] {
  const parts: TargetPart[] = [];
  let writingSpeaking = 0;
  for (const target of decision.focusParts) {
    if (
      !decision.focusSkills.some((s) => s.component === target.component) ||
      measured.has(target.component + ":" + target.part) ||
      parts.some(
        (p) => p.component === target.component && p.part === target.part,
      )
    )
      continue;
    if (
      productive(target.component) &&
      writingSpeaking >= cyclePolicy.checkpoint.maxProductiveParts
    )
      continue;
    parts.push(target);
    if (productive(target.component)) writingSpeaking++;
  }
  const maintenance = decision.maintenanceSkills
    .filter((s) => !productive(s))
    .flatMap((component) =>
      (component === "GRAMMAR_VOCAB" ? [1, 2] : [1, 2, 3, 4]).map((part) => ({
        component,
        part,
      })),
    );
  for (let offset = 0; offset < maintenance.length; offset++) {
    const target = maintenance[(week - 1 + offset) % maintenance.length];
    if (!measured.has(target.component + ":" + target.part)) {
      parts.push(target);
      break;
    }
  }
  return parts;
}
export interface CheckpointPaper {
  id: string;
  lastSubmitted: Date | null;
}
export function selectCheckpointPaper(papers: readonly CheckpointPaper[]) {
  const sorted = [...papers].sort(
    (a, b) =>
      (a.lastSubmitted?.getTime() ?? -Infinity) -
        (b.lastSubmitted?.getTime() ?? -Infinity) || a.id.localeCompare(b.id),
  );
  return sorted[0]
    ? { id: sorted[0].id, reused: !!sorted[0].lastSubmitted }
    : null;
}
