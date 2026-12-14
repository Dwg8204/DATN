import { APTIS_GENERAL_SEM as cycleSem } from '../../test-attempts/policies/aptis-general-sem';
import { roundReadingPoints } from "../../test-attempts/policies/reading-points";
import * as Joi from "joi";
import {
  AssessmentResult,
  SkillComponent,
} from "../../test-attempts/types/attempt.type";
import {
  fullProductiveEstimate,
  taskDescriptors,
  TaskRating,
} from "../../test-attempts/policies/aptis-productive-scale";
import { readingCefrEstimate } from "../../test-attempts/policies/reading-cefr.policy";
import {
  APTIS_GENERAL_BANDS,
  APTIS_GENERAL_CUT_SCORES,
} from "../../test-attempts/policies/aptis-general-cut-scores";
import { cyclePolicy } from "../../../config/personalization-dynamic";

// Technical Manual v2.2, Table 12. Application to weekly practice estimates is analogous.

const skills = Object.keys(cycleSem) as SkillComponent[];
const sources = [
  "PRACTICE",
  "PLACEMENT",
  "FULL_SKILL",
  "CHECKPOINT",
  "FULL_TEST",
] as const;
type Source = (typeof sources)[number];
export interface CycleAttempt {
  component: SkillComponent;
  submittedAt: Date;
  cycleAt?: Date;
  status: string;
  reused: boolean;
  source: Source;
  result: AssessmentResult | null;
}
interface Part {
  component: SkillComponent;
  part: number;
  earned: number;
  possible: number;
  items: number;
  answered: number;
  weight: number;
  ratio: number;
  margin: number | null;
  sources: Partial<Record<Source, number>>;
  carriedFromWeek: number | null;
  scoringVersion: string | null;
  hasLanguage: boolean;
}
type Trend = "TĂNG" | "GIẢM" | "GIỮ" | null;
interface Skill {
  component: SkillComponent;
  score50: number | null;
  cefr: string | null;
  scoringVersion: string | null;
  status: "FULL" | "PARTIAL" | "STALE";
  deltaPrev: number | null;
  deltaBaseline: number | null;
  trendPrev: Trend;
  trendBaseline: Trend;
}
export interface Measurement {
  version: "cycle-measure-v1";
  measuredAt: string;
  week: number;
  parts: Part[];
  skills: Skill[];
}
export interface Baseline extends Measurement {
  goalCriterion?: "CEFR";
  source: "HISTORY" | "PLACEMENT";
}
const component = Joi.string()
  .valid(...skills)
  .required();
const count = Joi.number().integer().min(0).required();
const nullableNumber = Joi.number().allow(null).required();
const version = Joi.string().allow(null).required();
const trend = Joi.string().valid("TĂNG", "GIẢM", "GIỮ", null).required();
const schema = Joi.object({
  version: Joi.string().valid("cycle-measure-v1").required(),
  measuredAt: Joi.string().isoDate().required(),
  week: count,
  parts: Joi.array()
    .items(
      Joi.object({
        component,
        part: Joi.number().integer().min(1).max(4).required(),
        earned: Joi.number().min(0).required(),
        possible: Joi.number().positive().required(),
        items: Joi.number().integer().positive().required(),
        answered: count,
        weight: Joi.number().positive().required(),
        margin: nullableNumber.min(0),
        ratio: Joi.number().min(0).max(1).required(),
        sources: Joi.object()
          .pattern(Joi.string().valid(...sources), count)
          .required(),
        carriedFromWeek: count.allow(null),
        scoringVersion: version,
        hasLanguage: Joi.boolean().required(),
      }),
    )
    .unique(
      (a: Part, b: Part) => a.component === b.component && a.part === b.part,
    )
    .required(),
  skills: Joi.array()
    .items(
      Joi.object({
        component,
        score50: nullableNumber.min(0).max(50),
        cefr: Joi.string()
          .valid(...APTIS_GENERAL_BANDS, null)
          .required(),
        scoringVersion: version,
        status: Joi.string().valid("FULL", "PARTIAL", "STALE").required(),
        deltaPrev: nullableNumber,
        deltaBaseline: nullableNumber,
        trendPrev: trend,
        trendBaseline: trend,
      }),
    )
    .length(skills.length)
    .unique("component")
    .required(),
}).required();
export function readMeasurement(raw: unknown): Measurement {
  Joi.assert(raw, schema, { convert: false });
  return raw as Measurement;
}
export function readBaseline(raw: unknown): Baseline {
  Joi.assert(
    raw,
    schema.keys({
      source: Joi.string().valid("HISTORY", "PLACEMENT").required(),
      goalCriterion: Joi.string().valid("CEFR"),
    }),
    { convert: false },
  );
  return raw as Baseline;
}
export function cycleTrend(
  component: SkillComponent,
  delta: number | null,
): Trend {
  if (delta === null) return null;
  const threshold = Math.SQRT2 * cycleSem[component];
  return delta > threshold ? "TĂNG" : delta < -threshold ? "GIẢM" : "GIỮ";
}
function rateSkill(component: SkillComponent, parts: Part[]) {
  if (component === "WRITING" || component === "SPEAKING") {
    const ratings = parts.map((p) => {
      const partNumber = p.part as TaskRating["partNumber"];
      const taskRating = Math.round(p.earned / p.items);
      return {
        partNumber,
        taskRating,
        hasLanguage: p.hasLanguage,
        ratingDescriptorLevel: taskDescriptors(component, partNumber)[
          taskRating
        ],
      };
    });
    const scaled = fullProductiveEstimate(component, ratings);
    return { score50: scaled.score, cefr: scaled.estimatedCefr };
  }
  const max = parts.reduce((sum, p) => sum + p.weight, 0);
  const earned = parts.reduce(
    (sum, p) =>
      sum +
      (component === "READING"
        ? roundReadingPoints(p.ratio * p.weight)
        : p.ratio * p.weight),
    0,
  );
  const score50 = (50 * earned) / max;
  if (component === "READING") {
    const cefr = readingCefrEstimate({
      component,
      scope: "FULL_SKILL",
      status: "SUBMITTED",
      score: roundReadingPoints(earned),
      max_score: max,
      result: {
        method: "OBJECTIVE",
        parts: parts.map((p) => ({ partNumber: p.part, maxScore: p.weight })),
        counts: {
          correct: parts.reduce((n, p) => n + p.earned, 0),
          incorrect: parts.reduce((n, p) => n + p.answered - p.earned, 0),
        },
      },
    });
    return {
      score50: (roundReadingPoints(earned) * 50) / max,
      cefr: cefr?.level ?? null,
    };
  }
  const cefr =
    component === "LISTENING" && parts.some((p) => p.answered)
      ? APTIS_GENERAL_BANDS[
          Math.max(
            0,
            APTIS_GENERAL_CUT_SCORES.LISTENING.filter((n) => score50 >= n)
              .length - 1,
          )
        ]
      : null;
  return { score50, cefr };
}
interface CycleWindow {
  start: Date;
  end: Date;
  measuredAt: Date;
  week: number;
  previous?: Measurement;
  baseline?: Baseline;
}
export function measureCycle(
  attempts: readonly CycleAttempt[],
  window: CycleWindow,
): Measurement {
  const rows = attempts
    .filter(
      (a) =>
        a.status === "SUBMITTED" &&
        !a.reused &&
        a.result &&
        (a.cycleAt ?? a.submittedAt) >= window.start &&
        (a.cycleAt ?? a.submittedAt) < window.end &&
        a.submittedAt <= window.measuredAt,
    )
    .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
  const parts: Part[] = [];
  const estimates: Skill[] = [];
  for (const component of skills) {
    const previous = window.previous ?? window.baseline;
    const oldParts =
      previous?.parts.filter((p) => p.component === component) ?? [];
    let scoringVersion = oldParts[0]?.scoringVersion ?? null;
    const versions = new Map<string | null, Map<number, Part>>();
    for (const attempt of rows.filter((a) => a.component === component)) {
      const result = attempt.result!;
      const productive = component === "WRITING" || component === "SPEAKING";
      const meta = result.writing?.metadata;
      const release =
        component === "WRITING"
          ? (meta?.gradingRelease ?? meta?.promptVersion)
          : (result.speaking?.gradingRelease ?? result.speaking?.version);
      if (
        productive
          ? result.method !== "AI" || !release
          : result.method !== "OBJECTIVE"
      )
        continue;
      if (!Array.isArray(result.items) || !Array.isArray(result.parts))
        continue;
      const hidden = new Set(result.assistance?.revealedKeys);
      for (const entry of result.parts) {
        const part = entry.partNumber;
        const items = result.items.filter((i) => i.partNumber === part);
        const clean = items.filter((i) => !hidden.has(i.key));
        if (!clean.length) continue;
        let earned: number,
          possible: number,
          count: number,
          answered: number,
          weight: number,
          hasLanguage = false;
        if (component === "WRITING" || component === "SPEAKING") {
          const rating = (
            component === "WRITING" ? result.writing : result.speaking
          )?.taskRatings?.find((r) => r.partNumber === part);
          if (!rating || clean.length !== items.length) continue;
          scoringVersion = release!;
          earned = rating.taskRating;
          possible = taskDescriptors(component, rating.partNumber).length - 1;
          count = 1;
          answered = Number(rating.hasLanguage);
          hasLanguage = rating.hasLanguage;
          weight = possible;
        } else {
          if (
            !entry.maxScore ||
            !clean.every((i) =>
              ["CORRECT", "INCORRECT", "SKIPPED"].includes(i.outcome),
            )
          )
            continue;
          earned = clean.filter((i) => i.outcome === "CORRECT").length;
          possible = count = clean.length;
          answered = clean.filter((i) => i.outcome !== "SKIPPED").length;
          weight = entry.maxScore;
        }
        const fresh = versions.get(scoringVersion) ?? new Map<number, Part>();
        versions.set(scoringVersion, fresh);
        const p = fresh.get(part) ?? {
          component,
          part,
          earned: 0,
          possible: 0,
          items: 0,
          answered: 0,
          weight,
          ratio: 0,
          margin: null as number | null,
          sources: {} as Part["sources"],
          hasLanguage: false,
          carriedFromWeek: null,
          scoringVersion,
        };
        p.earned += earned;
        p.possible += possible;
        p.items += count;
        p.answered += answered;
        p.hasLanguage ||= hasLanguage;
        p.sources[attempt.source] = (p.sources[attempt.source] ?? 0) + count;
        p.ratio = p.earned / p.possible;
        if (!productive)
          p.margin = 2 * Math.sqrt((p.ratio * (1 - p.ratio)) / p.items);
        fresh.set(part, p);
      }
    }
    const fresh = versions.get(scoringVersion) ?? new Map<number, Part>();
    for (const p of oldParts)
      if (!fresh.has(p.part) && p.scoringVersion === scoringVersion)
        fresh.set(p.part, {
          ...p,
          carriedFromWeek: p.carriedFromWeek ?? previous!.week,
        });
    const current = [...fresh.values()].sort((a, b) => a.part - b.part);
    parts.push(...current);
    const complete = (
      component === "GRAMMAR_VOCAB" ? [1, 2] : [1, 2, 3, 4]
    ).every((n) => fresh.has(n));
    const stale = current.some(
      (p) =>
        p.carriedFromWeek !== null &&
        window.week - p.carriedFromWeek > cyclePolicy.maxCarryCycles,
    );
    const status = stale ? "STALE" : complete ? "FULL" : "PARTIAL";
    const { score50, cefr } = complete
      ? rateSkill(component, current)
      : { score50: null, cefr: null };
    const diff = (m?: Measurement) => {
      const old = m?.skills.find((s) => s.component === component);
      return status === "FULL" &&
        score50 !== null &&
        old?.status === "FULL" &&
        old.score50 !== null &&
        old.scoringVersion === scoringVersion
        ? score50 - old.score50
        : null;
    };
    const deltaPrev = diff(window.previous),
      deltaBaseline = diff(window.baseline);
    estimates.push({
      component,
      score50,
      cefr,
      status,
      scoringVersion,
      deltaPrev,
      deltaBaseline,
      trendPrev: cycleTrend(component, deltaPrev),
      trendBaseline: cycleTrend(component, deltaBaseline),
    });
  }
  return readMeasurement({
    version: "cycle-measure-v1",
    measuredAt: window.measuredAt.toISOString(),
    week: window.week,
    parts,
    skills: estimates,
  });
}
