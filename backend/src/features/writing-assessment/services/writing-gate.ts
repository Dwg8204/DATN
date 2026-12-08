import {
  GRADING_RELEASE,
  ISSUE_TAXONOMY_VERSION,
} from "../../productive-evidence/grading-release";
import { JsonSchema } from "../../../common/ai/ai-provider.interface";
import { AiError } from "../../../common/ai/ai-error";
import {
  grammarEvidenceLevel,
  partTemplateSignals,
  majorityCopied,
  measureResponse,
  localVocabulary,
} from "../../productive-evidence/productive-evidence";
import { taskSpec } from "../../productive-evidence/aptis-task-specs-v1";
import {
  taskDescriptors,
  TaskRating,
} from "../../test-attempts/policies/aptis-productive-scale";
import { WritingInput } from "../contracts/writing-assessment-input";
import { EvidencePassage } from "./writing-evidence-ids";
import { assertShape } from "./writing-assessment-validator.service";

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  importableDocument,
  KnowledgeDocument,
} from "../../retrieval/knowledge-corpus";

const strategies = new Map<number, KnowledgeDocument>();
for (const file of ["corpus.json", "productive-strategies.json"]) {
  const docs: KnowledgeDocument[] = JSON.parse(
    readFileSync(
      resolve(__dirname, "../../../../resources/chatbot-knowledge", file),
      "utf8",
    ),
  );
  for (const doc of docs)
    if (
      doc.usage === "PART_STRATEGY" &&
      doc.component === "WRITING" &&
      doc.part &&
      importableDocument(doc)
    )
      strategies.set(doc.part, doc);
}

type Part = WritingInput["parts"][number];
const choice = (...values: string[]): JsonSchema => ({
  type: "string",
  enum: values,
});
const text: JsonSchema = { type: "string", minLength: 1, maxLength: 500 };
const list = (item: JsonSchema, maxItems: number): JsonSchema => ({
  type: "array",
  items: item,
  maxItems,
});
const object = (properties: Record<string, JsonSchema>): JsonSchema => ({
  type: "object",
  properties,
  required: Object.keys(properties),
});
const ids = list(text, 8);
const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
const fail = (reason: string): never => {
  throw new AiError(
    "AI_INVALID_RESPONSE",
    true,
    undefined,
    "WRITING_GATE_" + reason,
  );
};
const explanations: Record<string, string> = {
  NO_MEANINGFUL_OR_ON_TOPIC_RESPONSE:
    "Không có câu trả lời có nghĩa và đúng chủ đề.",
  W2_NOT_SENTENCES: "Part 2 chưa có câu với động từ chia.",
  MEMORISED_OFF_TOPIC: "Toàn bộ phần trả lời dùng câu né đề.",
  W2_SENTENCES_AND_TOPIC:
    "Part 2 cần viết thành câu và trả lời đúng chủ đề để đạt từ 3 điểm.",
  W3_TOPIC: "Số câu trả lời đúng chủ đề giới hạn điểm Part 3.",
  W3_ADEQUACY: "Chưa có hai câu trả lời đủ nội dung.",
  W4_REGISTER: "Điểm bị giới hạn theo số email giữ được văn phong phù hợp.",
  W4_NO_REGISTER:
    "Cả hai email thiếu dấu hiệu nhận biết văn phong theo người nhận.",
  W4_SAME_REGISTER:
    "Muốn đạt từ 5 điểm, hai email cần dùng hai văn phong khác nhau rõ rệt.",
  W4_TOPIC: "Một hoặc cả hai email chưa đáp ứng trọn vẹn chủ đề và mục đích.",
  GRAMMAR_TARGET_LEVEL_MISSING:
    "Dẫn chứng hợp lệ chưa thể hiện ngữ pháp ở mức mục tiêu.",
  EVIDENCE_UNVERIFIED:
    "Điểm tạm tính. Cần rà soát cấu trúc ngữ pháp mà hệ thống chưa nhận diện được.",
  ABOVE_TARGET_EVIDENCE:
    "Chưa đủ dẫn chứng cho tất cả tiêu chí mục tiêu và ít nhất một mặt vượt mức.",
};
export function writingGate(part: Part) {
  const number = part.partNumber as TaskRating["partNumber"];
  const spec = taskSpec((["W1", "W2", "W3", "W4"] as const)[number - 1]);
  const schema = object({
    language: choice("PRESENT", "NONE"),
    levelPlacement: choice(
      "BELOW_LOWER",
      "BELOW_TARGET",
      "TARGET",
      "ABOVE_TARGET",
      ...(number === 4 ? ["C2"] : []),
    ),
    sustained: choice("YES", "NO"),
    targetCriteriaMet: choice("YES", "NO"),
    exceededAreas: list(
      object({ criterion: text, evidenceId: text, level: choice(...levels) }),
      6,
    ),
    questionAdequacy: list(
      object({
        questionKey: text,
        status: choice("ADEQUATE", "INADEQUATE", "OFF_TOPIC", "MISSING"),
        onTopic: choice("YES", "PARTIAL", "NO"),
        register: choice("CONSISTENT", "INCONSISTENT", "NO_AWARENESS", "NA"),
        evidenceIds: ids,
      }),
      5,
    ),
    descriptorEvidence: list(
      object({
        criterion: choice(
          "GRAMMAR",
          "TASK",
          "VOCABULARY",
          "COHERENCE",
          "REGISTER",
          "MECHANICS",
        ),
        descriptor: text,
        evidenceId: text,
        structure: text,
        accurate: choice("YES", "NO"),
      }),
      24,
    ),
    detectedIssues: list(
      object({
        code: choice(...spec.issues),
        questionKey: text,
        evidenceIds: ids,
        reason: text,
      }),
      32,
    ),
  });
  let index: ReturnType<typeof localVocabulary> | undefined;
  try {
    index = localVocabulary();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const measurements = part.questions.map((q) => {
    const data = measureResponse(
      [part.context, part.instruction, q.prompt].join(" "),
      q.response,
      index ?? new Map(),
    );
    return {
      ...data,
      ...(number === 4 ? {registerSignals: {
        opening: q.response.trimStart().match(/^(?:dear\s+[^,\n.!?]{1,45}|hi(?:\s+[a-z-]+)?|hello(?:\s+[a-z-]+)?|hey(?:\s+[a-z-]+)?)(?=[,!\n]|$)/i)?.[0] ?? null,
        closing: q.response.match(/(?:^|[\n.!?]\s*)(yours (?:faithfully|sincerely)|(?:best|kind) regards|cheers|take care|best wishes|love|see you soon)[,!]?(?:\s+[a-z-]+){0,3}[.!]?\s*$/i)?.[1] ?? null,
        contractions: [...new Set(data.contractions)],
        informalWords: [...new Set(q.response.match(/\b(?:mate|buddy|cheers|gonna|wanna|hey)\b/gi) ?? [])],
      }} : {}),
      questionKey: q.questionKey,
      vocabulary: index ? data.vocabulary : null,
    };
  });
  const prompt =
    "Rate this single task using the task specification and Appendix H below. Return observations in gate. Never supply a numeric score. Assess every expected response, including missing responses. ADEQUATE in W1 means intelligible and responsive. Mark onTopic separately. Register applies only to W4. Opening, closing, contractions and informal words are observations to interpret in context, never automatic penalties. Cite a same-question passage for every nonblank response and issue; for missing content explain the absence. For each descriptor behind your best-fit placement, cite evidence. For grammar give the English structure name from local measurements when applicable, and whether it was used accurately in context. Measurements are observational and incomplete. Absence of a match does not prove absence of grammar. Diagnose GRAMMAR_TARGET_LEVEL_MISSING only when independently supported. For ABOVE_TARGET cite a descriptor for each target criterion and identify each exceeded area by the same criterion, evidenceId and performance level. Explain each issue in Vietnamese and include an actionable suggestion in its reason. Reserve C2 for Part 4. Use the feedback language for comments. " +
    JSON.stringify(spec);
  function rate(value: unknown, catalog: EvidencePassage[]) {
    const row = value as Record<string, unknown>;
    assertShape(row?.gate, schema);
    type Q = {
      questionKey: string;
      status: string;
      onTopic: string;
      register: string;
      evidenceIds: string[];
    };
    type D = {
      criterion: string;
      descriptor: string;
      evidenceId: string;
      structure: string;
      accurate: string;
    };
    type I = {
      code: string;
      questionKey: string;
      evidenceIds: string[];
      reason: string;
    };
    const g = row.gate as {
      language: string;
      levelPlacement: string;
      sustained: string;
      targetCriteriaMet: string;
      exceededAreas: { criterion: string; evidenceId: string; level: string }[];
      questionAdequacy: Q[];
      descriptorEvidence: D[];
      detectedIssues: I[];
    };
    const questions = g.questionAdequacy;
    if (
      questions.length !== part.questions.length ||
      new Set(questions.map((q) => q.questionKey)).size !== questions.length
    )
      fail("QUESTION_COVERAGE");
    const passages = new Map(catalog.map((p) => [p.id, p]));
    function checkIds(key: string, refs: string[]) {
      const q = part.questions.find((q) => q.questionKey === key);
      if (
        !q ||
        refs.some((id) => passages.get(id)?.questionKey !== key) ||
        Boolean(q.response.trim()) !== Boolean(refs.length)
      )
        fail("EVIDENCE");
    }
    for (const q of questions) {
      checkIds(q.questionKey, q.evidenceIds);
      const original = part.questions.find(
        (p) => p.questionKey === q.questionKey,
      )!;
      if (
        (q.status === "MISSING") !== !original.response.trim() ||
        (number !== 4 && q.register !== "NA") ||
        (number === 4 && q.status !== "MISSING" && q.register === "NA")
      )
        fail("QUESTION_STATUS");
    }
    for (const issue of g.detectedIssues)
      checkIds(issue.questionKey, issue.evidenceIds);
    const has = (code: string) => g.detectedIssues.some((i) => i.code === code);
    const flagged = (q: Q, ...codes: string[]) =>
      g.detectedIssues.some(
        (i) => i.questionKey === q.questionKey && codes.includes(i.code),
      );
    const topical = (q: Q) =>
      (q.onTopic === "YES" || (number === 1 && q.onTopic === "PARTIAL")) &&
      q.status !== "MISSING" &&
      q.status !== "OFF_TOPIC" &&
      !flagged(
        q,
        "QUESTION_OFF_TOPIC",
        "MEMORISED_OFF_TOPIC",
        "W4_PURPOSE_NOT_ADDRESSED",
      );
    const adequate = questions.filter(
      (q) =>
        topical(q) &&
        q.status === "ADEQUATE" &&
        !flagged(
          q,
          "W3_NO_WIDER_PERSPECTIVE",
          "QUESTION_INADEQUATE",
          "UNINTELLIGIBLE",
        ),
    ).length;
    const onTopic = questions.filter(topical).length;
    function eligible(d: D) {
      if (!passages.has(d.evidenceId)) return false;
      const passage = passages.get(d.evidenceId)!;
      const q = part.questions.find(
        (q) => q.questionKey === passage.questionKey,
      )!;
      const m = measurements.find((m) => m.questionKey === q.questionKey)!;
      for (
        let pos = q.response.indexOf(passage.text);
        pos >= 0;
        pos = q.response.indexOf(passage.text, pos + 1)
      ) {
        if (
          !majorityCopied(passage.text, pos, m.spans)
        )
          return true;
      }
      return false;
    }
    const target = levels.indexOf(spec.targetGrammar!);
    const descriptors = g.descriptorEvidence.filter(
      (d) =>
        d.accurate === "YES" &&
        eligible(d) &&
        (d.criterion !== "GRAMMAR" || (structureLevel(d) ?? target) >= target),
    );
    function structureLevel(d: D) {
      const passage = passages.get(d.evidenceId)!;
      const m = measurements.find(
        (m) => m.questionKey === passage.questionKey,
      )!;
      const structure = m.structures.find(
        (s) =>
          s.label.toLowerCase() === d.structure.toLowerCase() &&
          passage.text.includes(s.quote),
      );
      return grammarEvidenceLevel(d.structure, target, !!structure);
    }
    const required = [
      "TASK",
      "GRAMMAR",
      "VOCABULARY",
      "COHERENCE",
      number === 4 ? "REGISTER" : "MECHANICS",
    ];
    const exceeded = g.exceededAreas.filter(
      (a) =>
        descriptors.some(
          (d) =>
            d.criterion === a.criterion &&
            d.evidenceId === a.evidenceId &&
            (d.criterion !== "GRAMMAR" || (structureLevel(d) ?? -1) > target),
        ) && levels.indexOf(a.level) > target,
    );
    const both =
      g.targetCriteriaMet === "YES" &&
      required.every((c) => descriptors.some((d) => d.criterion === c)) &&
      exceeded.length > 0;
    let score = {
      BELOW_LOWER: 0,
      BELOW_TARGET: g.sustained === "YES" ? 2 : 1,
      TARGET: g.sustained === "YES" ? 4 : 3,
      ABOVE_TARGET: both ? 5 : 4,
      C2:
        number === 4 && both
          ? exceeded.some((a) => a.level === "C2")
            ? 6
            : 5
          : 4,
    }[g.levelPlacement]!;
    const reasons: string[] = [];
    if (
      number !== 1 &&
      ["ABOVE_TARGET", "C2"].includes(g.levelPlacement) &&
      !both
    )
      reasons.push("ABOVE_TARGET_EVIDENCE");
    const cap = (n: number, reason: string) => {
      if (score > n) {
        score = n;
        reasons.push(reason);
      }
    };
    if (number === 1)
      score = adequate === 5 ? 3 : adequate >= 3 ? 2 : adequate >= 1 ? 1 : 0;
    if (
      g.language === "NONE" ||
      questions.every(
        (q) =>
          q.onTopic === "NO" || q.status === "OFF_TOPIC" ||
          q.status === "MISSING" ||
          flagged(q, "NO_MEANINGFUL_LANGUAGE", "MEMORISED_OFF_TOPIC"),
      )
    )
      cap(0, "NO_MEANINGFUL_OR_ON_TOPIC_RESPONSE");
    if (
      number === 2 &&
      (has("W2_NOT_SENTENCES") || has("WORDS_PHRASES_ONLY") || onTopic !== 1)
    )
      cap(2, "W2_SENTENCES_AND_TOPIC");
    const local = partTemplateSignals(measurements);
    if (local.avoidanceOnly) cap(0, "MEMORISED_OFF_TOPIC");
    const notSentences = number === 2 && !measurements.some(m => m.finiteVerbCandidate);
    if (notSentences) cap(2, "W2_NOT_SENTENCES");
    if (number === 3) {
      cap(onTopic < 2 ? 1 : onTopic === 2 ? 3 : 5, "W3_TOPIC");
      if (adequate < 2) cap(2, "W3_ADEQUACY");
    }
    if (number === 4) {
      const registers = questions.filter(
        (q) =>
          q.register === "CONSISTENT" &&
          !flagged(
            q,
            "W4_REGISTER_INCONSISTENT",
            "W4_FORMAL_IN_INFORMAL",
            "W4_INFORMAL_IN_FORMAL",
          ) &&
          q.status !== "MISSING",
      ).length;
      cap(registers === 2 ? 6 : registers === 1 ? 3 : 2, "W4_REGISTER");
      if (
        questions.every(
          (q) => q.register === "NO_AWARENESS" || q.status === "MISSING",
        )
      )
        cap(1, "W4_NO_REGISTER");
      if (has("W4_SAME_REGISTER")) cap(4, "W4_SAME_REGISTER");
      if (onTopic < 2) cap(3, "W4_TOPIC");
    }
    let review = false;
    if (number !== 1 && score >= 3) {
      const grammar = descriptors.filter((d) => d.criterion === "GRAMMAR");
      if (!grammar.some((d) => (structureLevel(d) ?? -1) >= target)) {
        if (!grammar.some((d) => structureLevel(d) === undefined))
          cap(2, "GRAMMAR_TARGET_LEVEL_MISSING");
        else {
          review = true;
          reasons.push("EVIDENCE_UNVERIFIED");
        }
      }
    }
    const strategy = strategies.get(number);
    const flags = new Set<string>();
    if (local.templateHeavy) flags.add("TEMPLATE_HEAVY");
    if (local.avoidanceOnly) flags.add("MEMORISED_OFF_TOPIC");
    if (notSentences) flags.add("W2_NOT_SENTENCES");
    if (
      reasons.some(
        (r) =>
          ![
            "ABOVE_TARGET_EVIDENCE",
            "EVIDENCE_UNVERIFIED",
            "GRAMMAR_TARGET_LEVEL_MISSING",
          ].includes(r),
      )
    )
      flags.add("RATING_CAPPED_RULE");
    if (
      reasons.includes("ABOVE_TARGET_EVIDENCE") ||
      reasons.includes("GRAMMAR_TARGET_LEVEL_MISSING")
    )
      flags.add("RATING_CAPPED_EVIDENCE");
    if (
      g.descriptorEvidence.some(
        (d) =>
          !eligible(d) ||
          (d.criterion === "GRAMMAR" && (structureLevel(d) ?? target) < target),
      )
    )
      flags.add("EVIDENCE_REJECTED");
    for (const code of ["TEMPLATE_HEAVY", "MEMORISED_OFF_TOPIC"])
      if (has(code)) flags.add(code);
    delete row.gate;
    return {
      partNumber: number,
      taskRating: score,
      ratingDescriptorLevel: taskDescriptors("WRITING", number)[score],
      hasLanguage: g.language === "PRESENT",
      evidenceIds: [...new Set(questions.flatMap((q) => q.evidenceIds))],
      reviewRequired: review,
      flags: [...flags],
      issues: g.detectedIssues.map((i) => ({
        questionKey: i.questionKey,
        code: i.code,
        reason: i.reason,
      })),
      strategy:
        strategy && g.detectedIssues.length
          ? { key: strategy.key, text: strategy.sections[0].text }
          : undefined,
      rationale:
        "Writing Part " +
        number +
        " · " +
        score +
        "/" +
        spec.maximum +
        " · " +
        adequate +
        "/" +
        questions.length +
        " câu đạt yêu cầu · TM tr. " +
        spec.page +
        ", 94–96" +
        (reasons.length
          ? " · " + reasons.map((r) => explanations[r]).join(" ")
          : ""),
      ...(number === 4 ? {registerObservations: measurements.map(m => ({questionKey: m.questionKey, ...m.registerSignals}))} : {}),
      gate: {
        ...g,
        measurements,
        reasons,
        release: GRADING_RELEASE,
        taxonomyVersion: ISSUE_TAXONOMY_VERSION,
        sourcePage: spec.page,
      },
    };
  }
  return { schema, prompt, measurements, rate };
}
