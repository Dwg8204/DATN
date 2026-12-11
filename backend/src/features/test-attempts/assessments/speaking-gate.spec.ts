import { PartNumber, speechEvidence, speakingGate } from "./speaking-gate";
import {
  taskSpec,
  ProductiveTask,
} from "../../productive-evidence/aptis-task-specs-v1";

function sample(n: PartNumber, prompt = "Tell us what happened.", transcript = "She had been waiting.", withLexis = true) {
  if (n === 4 && withLexis) transcript += " We reached a compromise. We weighed the alternatives.";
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
    ...(n === 4 ? {lexicalChecks: (withLexis ? ["reached a compromise", "weighed the alternatives"] : []).map((phrase, i) => ({
      phrase, evidenceId: evidence[0].passages.find(p => p.text.includes(phrase))!.id,
      verdict: "PRECISE_NATURAL", meaningInContext: ["agreed on a solution", "compared options"][i],
      collocationReason: "Conventional expression for a decision.", correction: "",
    }))} : {}),
    detectedIssues: [] as {
      code: string;
      questionKey: string;
      evidenceIds: string[];
      reason: string;
    }[],
  };
  if (n === 4) {
    for (const criterion of ["TASK", "VOCABULARY", "FLUENCY", "PRONUNCIATION"]) {
      raw.descriptorEvidence.push({...descriptor, criterion,
        evidenceId: ["FLUENCY", "PRONUNCIATION"].includes(criterion) ? questions[0].recordingKey : descriptor.evidenceId});
    }
  }
  for (const check of raw.lexicalChecks ?? []) raw.descriptorEvidence.push({...descriptor, criterion: "VOCABULARY",
    evidenceId: check.evidenceId, observation: 'Uses "' + check.phrase + '" appropriately.'});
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
  it.each([
    ['Uses “flowers” and “our home”.', true],
    ["Uses 'flowers' and 'green plants'.", false],
    ['Uses "flowers for our home.".', true],
    ['Uses "flower".', false],
    ['Uses "flowers for home".', false],
    ['Uses "flowers" and "plants.', false],
    ['Uses everyday vocabulary.', false],
  ])("checks every Part 1 vocabulary quote against its own passage: %s", (observation, accepted) => {
    const h = sample(1, "Describe the shop.", "We buy some flowers for our home. There are green plants.");
    Object.assign(h.descriptor, { criterion: "VOCABULARY", observation });
    expect(h.rate().audit.flags.includes("EVIDENCE_REJECTED")).toBe(!accepted);
  });
  it("requests another provider response when an assessed Part omits grammar", () => {
    const key = "p1:q1";
    const gate = speakingGate(1, [{ key, recordingKey: key, text: "Describe your day." }], []);
    const h = sample(1);
    const raw = {...h.raw, questionAdequacy: [{key, status: "MISSING", onTopic: "NO", evidenceIds: []}],
      descriptorEvidence: ["TASK","VOCABULARY","PRONUNCIATION","FLUENCY"].map(criterion => ({
        ...h.descriptor, questionKey: key, criterion, accurate: "NO",
      }))};
    expect(() => gate.rate(raw, new Set([key]), true)).toThrow("SPEAKING_GATE_INVALID");
    raw.descriptorEvidence.push({...h.descriptor, questionKey: key, criterion: "GRAMMAR", accurate: "NO"});
    expect(gate.rate(raw, new Set([key]), true).audit.criterionBands.GRAMMAR).toBeNull();
  });
  it("grounds words named in audible judgements in the same recording", () => {
    const h = sample(1, "Describe the shop.", "There are many flowers and green plants.");
    Object.assign(h.descriptor, {criterion: "PRONUNCIATION", evidenceId: h.rows[0].key, observation: 'Clear stress on "flowers".'});
    expect(h.rate().audit.criterionBands.PRONUNCIATION).toBe("B2");
    h.descriptor.observation = 'Mispronounced "vegetables".';
    expect(h.rate().audit.criterionBands.PRONUNCIATION).toBeNull();
  });
  it("gives Part 1 separate passage IDs for each recording and omits copied passages", () => {
    const questions = [1, 2].map(n => ({ key: "p1:q" + n, recordingKey: "p1:q" + n, text: "I work in a small shop." }));
    const evidence = questions.map(q => speechEvidence(q.key, q.text,
      "I work in a small shop. I enjoy talking to customers.", { durationSeconds: 12, activeSeconds: 9 }));
    const guide = speakingGate(1, questions, evidence).passageGuide;
    for (const [i, recording] of guide.entries()) {
      expect(recording.recordingKey).toBe(questions[i].key);
      expect(recording.allowedTextPassages).toEqual([
        { evidenceId: questions[i].key + ":e1", text: "I enjoy talking to customers." },
      ]);
    }
    expect(guide).toHaveLength(2);
  });
  it("accepts an abbreviated label only in a passage with the verified construction", () => {
    const rate = (text: string) => {
      const h = sample(1, "Describe a hobby.", text);
      h.descriptor.structure = "Verb + ing/infinitive";
      h.descriptor.level = "A2";
      return h.rate().rating;
    };
    expect(rate("I like listening to music.").reviewRequired).toBe(false);
    expect(rate("I like music.").reviewRequired).toBe(true);
  });
  it.each(["GRAMMAR", "TASK", "VOCABULARY", "PRONUNCIATION", "FLUENCY"])("requires B2 support in %s for S4", criterion => {
    const h = sample(4);
    h.raw.descriptorEvidence.filter(d => d.criterion === criterion).forEach(d => d.level = "B1");
    expect(h.rate().rating).toMatchObject({taskRating: 2, ratingDescriptorLevel: "B1.2"});
  });
  it("caps S4 when one of the two lexical examples needs a correction", () => {
    const h = sample(4);
    h.raw.lexicalChecks![0].verdict = "AWKWARD";
    h.raw.lexicalChecks![0].correction = "a more natural expression";
    expect(h.rate().audit.criterionBands.VOCABULARY).toBe("B1");
    expect(h.rate().rating.taskRating).toBe(2);
  });
  it("resolves a contradictory S4 zero only with complete independent B1 evidence", () => {
    const h = sample(4);
    h.raw.descriptorEvidence.splice(1);
    h.raw.placement = "BELOW_LOWER";
    for (const criterion of ["VOCABULARY", "TASK", "FLUENCY", "PRONUNCIATION"]) {
      h.raw.descriptorEvidence.push({...h.descriptor, criterion, level: "B1",
        evidenceId: ["FLUENCY", "PRONUNCIATION"].includes(criterion) ? h.rows[0].key : h.descriptor.evidenceId});
    }
    expect(h.rate().rating.taskRating).toBe(1);
    h.raw.descriptorEvidence.pop();
    expect(h.rate().rating.taskRating).toBe(0);
  });
  it("caps a wholly memorised avoidance transcript even when the AI reports no issue", () => {
    const h = sample(4, "Describe a challenge.", "I am sorry but I don't know how to answer this question.", false);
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
