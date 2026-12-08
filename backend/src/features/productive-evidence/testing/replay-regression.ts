import { readFileSync } from "node:fs";
import { join } from "node:path";
import { WritingInput } from "../../writing-assessment/contracts/writing-assessment-input";
import { writingGate } from "../../writing-assessment/services/writing-gate";
import { writingEvidenceCatalog } from "../../writing-assessment/services/writing-evidence-ids";
import {
  speakingGate,
  speechEvidence,
} from "../../test-attempts/assessments/speaking-gate";
import { RegressionCase } from "./regression-cases";

export const observations: Record<string, unknown> = JSON.parse(readFileSync(join(__dirname, "observations.json"), "utf8"));

function key(c: RegressionCase, i: number) {
  return "p" + c.part + ":q" + (i + 1);
}
function writing(c: RegressionCase, observation: unknown) {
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
    catalog = writingEvidenceCatalog(input, policy.measurements);
  const result = policy.rate({ gate: observation }, catalog);
  return {
    score: result.taskRating,
    issues: [...result.issues.map((i) => i.code), ...result.gate.reasons],
    review: result.reviewRequired,
  };
}
function speaking(c: RegressionCase, observation: unknown) {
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
  const result = speakingGate(c.part, questions, evidence).rate(
    observation,
    new Set(evidence.map((e) => e.key)),
  );
  return {
    score: result.rating.taskRating,
    issues: result.audit.detectedIssues.map((i) => i.code),
    review: result.rating.reviewRequired,
  };
}
export function replay(c: RegressionCase, observation = observations[c.id]) {
  if (!observation) throw new Error("Missing offline observation for " + c.id);
  return c.skill === "WRITING" ? writing(c, observation) : speaking(c, observation);
}
