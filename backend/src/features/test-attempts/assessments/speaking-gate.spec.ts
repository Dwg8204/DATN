import { PartNumber, speechEvidence, speakingGate } from "./speaking-gate";
import {
  taskSpec,
  ProductiveTask,
} from "../../productive-evidence/aptis-task-specs-v1";

function sample(n: PartNumber, prompt = "Tell us what happened.", transcript = "She had been waiting.") {
  const questions = [1, 2, 3].map((i) => ({
    key: "p" + n + ":q" + i,
    recordingKey: "p" + n + ":q" + (n === 4 ? 1 : i),
    text: prompt,
  }));
  const keys = new Set(questions.map((q) => q.recordingKey));
  const evidence = Array.from(keys, (key) =>
    speechEvidence(key, prompt, transcript, {
      durationSeconds: 20,
      activeSeconds: 15,
    }),
  );
  const policy = speakingGate(n, questions, evidence);
  const rows = questions.map((q) => ({
    key: q.key,
    status: "ADEQUATE",
    onTopic: "YES",
    evidenceIds: [q.recordingKey + ":e0"],
  }));
  const descriptor = {
    criterion: "GRAMMAR",
    questionKey: rows[0].key,
    evidenceId: rows[0].evidenceIds[0],
    structure: "Past perfect continuous",
    accurate: "YES",
    transcriptReliable: "YES",
    level: "B2",
    observation: "The speaker used the past perfect continuous.",
  };
  const raw = {
    placement: "TARGET",
    sustained: "YES",
    coherentTurn: "YES",
    questionAdequacy: rows,
    descriptorEvidence: [descriptor],
    detectedIssues: [] as {
      code: string;
      questionKey: string;
      evidenceIds: string[];
      reason: string;
    }[],
  };
  const issue = (code: string, i = 0) =>
    raw.detectedIssues.push({
      code,
      questionKey: rows[i].key,
      evidenceIds: rows[i].evidenceIds,
      reason: "Cần phát triển ý.",
    });
  return {
    rows,
    raw,
    descriptor,
    issue,
    keys,
    rate: () => policy.rate(raw, keys),
  };
}
describe("Speaking evidence and server scoring", () => {
  it("caps a wholly memorised avoidance transcript even when the AI reports no issue", () => {
    const h = sample(4, "Describe a challenge.", "I am sorry but I don't know how to answer this question.");
    expect(h.rate().rating.taskRating).toBe(0);
    expect(h.rate().audit.flags).toContain("MEMORISED_OFF_TOPIC");
  });
  it("keeps original relative clauses after a copied opening", () => {
    const h = sample(4, "Tell me what happened.", "Dear Sir or Madam, the manager who runs the club has closed it.");
    h.descriptor.structure = "Relative clauses";
    expect(h.rate().rating).toMatchObject({taskRating:4, reviewRequired:false});
  });
  it.each([1, 2, 3, 4] as const)("accepts verified grammar for Part %i", (n) =>
    expect(sample(n).rate().rating).toMatchObject({
      taskRating: 4,
      reviewRequired: false,
    }),
  );
  it.each([
    [1, 1],
    [2, 3],
    [3, 4],
  ])("%i topical questions cap S2 at %i", (count, expected) => {
    const h = sample(2);
    h.rows.slice(count).forEach((q) => (q.onTopic = "NO"));
    expect(h.rate().rating.taskRating).toBe(expected);
  });
  it("requires two adequate responses for band 3", () => {
    const h = sample(2);
    h.issue("S2_NO_PERSONAL_LINK", 1);
    h.issue("S2_NO_OPINION_REASON", 2);
    expect(h.rate().rating.taskRating).toBe(2);
  });
  it("caps missing comparison at 3", () => {
    const h = sample(3);
    h.issue("S3_NO_COMPARISON", 1);
    expect(h.rate().rating.taskRating).toBe(3);
  });
  it("assesses three prompts on one recording and uses length only as feedback", () => {
    const h = sample(4);
    h.issue("S4_SHORT_TURN");
    expect(h.rate().rating.taskRating).toBe(4);
    h.issue("S4_NO_ABSTRACT_DISCUSSION", 2);
    expect(h.rate().rating.taskRating).toBe(3);
    h.raw.coherentTurn = "NO";
    expect(h.rate().rating.taskRating).toBe(2);
  });
  it("marks an unreliable transcript even after a lower independent cap", () => {
    const h = sample(3);
    h.descriptor.transcriptReliable = "NO";
    expect(h.rate().rating.reviewRequired).toBe(true);
    h.rows[0].onTopic = h.rows[1].onTopic = "NO";
    expect(h.rate().rating).toMatchObject({
      taskRating: 1,
      reviewRequired: true,
    });
  });
  it("rejects audio-only grammar and ignores a self-reported high band", () => {
    const h = sample(4);
    h.descriptor.structure = "Present simple";
    h.descriptor.level = "C2";
    expect(h.rate().rating.taskRating).toBe(2);
    h.descriptor.structure = "Relative clauses";
    h.descriptor.transcriptReliable = "NO";
    h.descriptor.evidenceId = h.rows[0].key;
    expect(h.rate().rating).toMatchObject({
      taskRating: 2,
      reviewRequired: true,
    });
    expect(h.rate().audit.flags).toContain("TRANSCRIPT_UNRELIABLE");
  });
  it("excludes copied passages and fabricated descriptor IDs", () => {
    const h = sample(4, "She had been waiting.");
    expect(h.rate().rating.taskRating).toBe(2);
    const independent = sample(4);
    independent.raw.descriptorEvidence.push({
      ...independent.descriptor,
      evidenceId: "invalid",
    });
    expect(independent.rate().rating.taskRating).toBe(4);
    expect(independent.rate().audit.flags).toContain("EVIDENCE_REJECTED");
  });
  it("rejects cross-question evidence and duplicate questions", () => {
    const h = sample(2);
    h.rows[0].evidenceIds = h.rows[1].evidenceIds;
    expect(h.rate).toThrow();
    h.rows[0] = h.rows[1];
    expect(h.rate).toThrow();
  });
  it("needs all criteria and exceeded evidence for 5, and C2 evidence for 6", () => {
    const h = sample(4);
    h.raw.placement = "C2";
    expect(h.rate().rating.taskRating).toBe(4);
    for (const criterion of ["TASK", "VOCABULARY", "PRONUNCIATION", "FLUENCY"])
      h.raw.descriptorEvidence.push({
        ...h.descriptor,
        criterion,
        level: "C1",
      });
    expect(h.rate().rating.taskRating).toBe(5);
    h.raw.descriptorEvidence[2].level = "C2";
    expect(h.rate().rating.taskRating).toBe(6);
  });
  it("maps below-target placement using sustained performance", () => {
    const h = sample(1);
    h.raw.placement = "BELOW_TARGET";
    expect(h.rate().rating.taskRating).toBe(2);
    h.raw.sustained = "NO";
    expect(h.rate().rating.taskRating).toBe(1);
  });
  it("assigns zero to entirely off-topic speech and distinguishes silence", () => {
    const h = sample(1);
    h.rows.forEach((q) => (q.status = "OFF_TOPIC"));
    expect(h.rate().rating).toMatchObject({ taskRating: 0, hasLanguage: true });
    h.keys.clear();
    h.rows.forEach((q) =>
      Object.assign(q, { status: "MISSING", evidenceIds: [] }),
    );
    expect(h.rate().rating).toMatchObject({
      taskRating: 0,
      hasLanguage: false,
    });
  });
  for (const n of [1, 2, 3, 4] as const) {
    it.each(taskSpec(("S" + n) as ProductiveTask).issues)(
      "records supported S" + n + " issue %s",
      (code) => {
        const h = sample(n);
        h.issue(code);
        expect(h.rate().audit.detectedIssues[0].code).toBe(code);
      },
    );
  }
});
