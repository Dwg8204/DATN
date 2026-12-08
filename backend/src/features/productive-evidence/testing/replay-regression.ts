import { WritingInput } from "../../writing-assessment/contracts/writing-assessment-input";
import { writingGate } from "../../writing-assessment/services/writing-gate";
import { writingEvidenceCatalog } from "../../writing-assessment/services/writing-evidence-ids";
import {
  speakingGate,
  speechEvidence,
} from "../../test-attempts/assessments/speaking-gate";
import { RegressionCase } from "./regression-cases";

// These are fixed layer-two observations for replay, independent of the expected
// score ranges in the case catalogue. They are not independent model ratings.
function key(c: RegressionCase, i: number) {
  return "p" + c.part + ":q" + (i + 1);
}
function writing(c: RegressionCase) {
  const questions = c.questions.map((prompt, i) => ({
    questionKey: key(c, i),
    prompt,
    response: c.answers[i],
    wordCount: c.answers[i].split(/\s+/).length,
    minimumWords: null,
    register: null,
  }));
  const part = {
    partNumber: c.part,
    context: c.context,
    instruction: "",
    questions,
  };
  const input: WritingInput = {
    scope: "PART",
    feedbackLocale: "vi",
    rubricVersion: "aptis-writing-scales-v1",
    parts: [part],
    assistance: { revealedKeys: [] },
  };
  const policy = writingGate(part),
    catalog = writingEvidenceCatalog(input);
  const detectedIssues: {
    code: string;
    questionKey: string;
    evidenceIds: string[];
    reason: string;
  }[] = [];
  const rows = questions.map((q, i) => {
    const e = policy.measurements[i];
    const citation = catalog.find((p) => p.questionKey === q.questionKey)!;
    const record = (code: string) =>
      detectedIssues.push({
        questionKey: q.questionKey,
        code,
        evidenceIds: [citation.id],
        reason: "Offline replay of a recorded observation.",
      });
    if (e.copiedWords >= 4 && q.response === q.prompt) record("PROMPT_COPY");
    if (e.spans.some((s) => s.kind === "avoidance"))
      record("MEMORISED_OFF_TOPIC");
    if (
      e.spans.some((s) => s.kind === "formula") &&
      e.spans.some((s) => s.kind === "informal")
    )
      record("TEMPLATE_HEAVY");
    if (i === 1 && q.response.startsWith("Hey mate!"))
      record("W4_INFORMAL_IN_FORMAL");
    const irrelevant = [
      "joined-templates",
      "avoidance",
      "prompt-copy",
    ].includes(c.id);
    return {
      questionKey: q.questionKey,
      evidenceIds: [citation.id],
      status: irrelevant ? "OFF_TOPIC" : "ADEQUATE",
      onTopic: irrelevant ? "NO" : "YES",
      register:
        c.part !== 4
          ? "NA"
          : q.response.startsWith("Hey mate!")
            ? "INCONSISTENT"
            : "CONSISTENT",
    };
  });
  // Cite the observed construction, including a deliberately inflated placement
  // for the long W4 response. A lower attested level must still impose the cap.
  const named: Record<string, string> = {
    "ladder-A2": "Past continuous",
    "ladder-B1": "Past perfect",
    "ladder-B2": "Past perfect continuous",
    "long-a2": "Present perfect",
  };
  const structure =
    named[c.id] ??
    {
      1: "Personal information",
      2: "Would like + infinitive",
      3: "Simple past",
      4: "Present perfect passive",
    }[c.part];
  const hit = policy.measurements[0].structures.find(
    (s) => s.label === structure,
  );
  const passage = hit
    ? catalog.find(
        (p) =>
          p.questionKey === questions[0].questionKey &&
          p.text.includes(hit.quote),
      )
    : catalog[0];
  const observations = {
    language: "PRESENT",
    levelPlacement: "TARGET",
    sustained: c.id === "ladder-B1" ? "NO" : "YES",
    targetCriteriaMet: "NO",
    exceededAreas: [],
    questionAdequacy: rows,
    detectedIssues,
    descriptorEvidence: [
      {
        criterion: "GRAMMAR",
        descriptor: "Grammar in the cited passage",
        evidenceId: passage!.id,
        structure,
        accurate: "YES",
      },
    ],
  };
  const result = policy.rate({ gate: observations }, catalog);
  return {
    score: result.taskRating,
    issues: [...result.issues.map((i) => i.code), ...result.gate.reasons],
    review: result.reviewRequired,
  };
}
function speaking(c: RegressionCase) {
  const questions = c.questions.map((text, i) => ({
    key: key(c, i),
    text,
    recordingKey: key(c, c.part === 4 ? 0 : i),
  }));
  const evidence = c.answers.map((answer, i) =>
    speechEvidence(
      key(c, i),
      [
        c.context,
        ...questions
          .filter((q) => q.recordingKey === key(c, i))
          .map((q) => q.text),
      ].join(" "),
      answer,
      { durationSeconds: 0, activeSeconds: 0 },
    ),
  );
  const rows = questions.map((q) => ({
    key: q.key,
    status: "ADEQUATE",
    onTopic: "YES",
    evidenceIds: [q.recordingKey + ":e0"],
  }));
  const detectedIssues: {
    code: string;
    questionKey: string;
    evidenceIds: string[];
    reason: string;
  }[] = [];
  const observed: Record<string, [number, string]> = {
    "no-comparison": [0, "S3_NO_COMPARISON"],
    "no-photo": [0, "S2_NO_PHOTO_DESCRIPTION"],
    "personal-only": [2, "S4_NO_ABSTRACT_DISCUSSION"],
  };
  if (c.id === "S2-anchor" || c.id === "S3-anchor")
    rows[0].status = "INADEQUATE"; // the sample describes an approach to the image task
  if (observed[c.id]) {
    const [i, code] = observed[c.id];
    rows[i].status = "INADEQUATE";
    if (code === "S2_NO_PHOTO_DESCRIPTION") rows[i].onTopic = "NO";
    detectedIssues.push({
      code,
      questionKey: rows[i].key,
      evidenceIds: rows[i].evidenceIds,
      reason: "Offline semantic observation.",
    });
  }
  const gate = speakingGate(c.part, questions, evidence);
  // S1: cite the third answer, "I admire my mother because she is patient and hardworking.".
  const grammarRow = rows[c.part === 1 ? 2 : 0];
  const result = gate.rate(
    {
      placement: "TARGET",
      sustained: "YES",
      coherentTurn: "YES",
      questionAdequacy: rows,
      detectedIssues,
      descriptorEvidence: [
        {
          criterion: "GRAMMAR",
          questionKey: grammarRow.key,
          evidenceId: grammarRow.evidenceIds[0],
          structure: {
            1: "Connecting words expressing cause and effect, contrast etc.",
            2: "Conditional modal",
            3: "Conditional modal",
            4: "Relative clause",
          }[c.part],
          accurate: "YES",
          transcriptReliable: "YES",
          level: c.part === 4 ? "B2" : c.part === 1 ? "A2" : "B1",
          observation: "Provisional transcript-only fixture.",
        },
      ],
    },
    new Set(evidence.map((e) => e.key)),
  );
  return {
    score: result.rating.taskRating,
    issues: result.audit.detectedIssues.map((i) => i.code),
    review: result.rating.reviewRequired,
  };
}
export function replay(c: RegressionCase) {
  return c.skill === "WRITING" ? writing(c) : speaking(c);
}
