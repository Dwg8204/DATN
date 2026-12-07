import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { taskSpec } from "../aptis-task-specs-v1";
import { GRADING_RELEASE, ISSUE_TAXONOMY_VERSION } from "../grading-release";
import { localVocabulary } from "../productive-evidence";
import { WRITING_GATE_VERSION } from "../../writing-assessment/writing-prompt-version";
import { SPEAKING_GATE_VERSION } from "../../test-attempts/assessments/speaking-gate";
import { PRODUCTIVE_SCALE_VERSION } from "../../test-attempts/policies/aptis-productive-scale";
import { regressionCases } from "./regression-cases";

const backend = resolve(__dirname, "../../../..");
const resource = (name: string) =>
  resolve(backend, "resources/productive-evidence", name);
const lock = JSON.parse(
  readFileSync(resource("grading-v2.lock.json"), "utf8"),
) as {
  files: Record<string, string>;
  secondaryCasesSha256: string;
  bnc: { entries: number; sha256: string };
};
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
describe("frozen grading release", () => {
  it("matches runtime versions", () => {
    expect(lock).toMatchObject({
      release: GRADING_RELEASE,
      writing: WRITING_GATE_VERSION,
      speaking: SPEAKING_GATE_VERSION,
      taxonomy: ISSUE_TAXONOMY_VERSION,
      scale: PRODUCTIVE_SCALE_VERSION,
      taskSpec: taskSpec("W1").version,
    });
  });
  it.each(Object.entries(lock.files))("pins %s", (file, digest) => {
    const text = readFileSync(resolve(backend, file), "utf8")
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n");
    expect(sha(text)).toBe(digest);
  });
  it("pins the prompts, answers, image references and expectations for all secondary cases", () => {
    expect(sha(JSON.stringify(regressionCases))).toBe(
      lock.secondaryCasesSha256,
    );
  });
  (existsSync(resource("bnc-local.json")) ? it : it.skip)(
    "verifies the installed BNC snapshot before using it",
    () => {
      const data = JSON.parse(readFileSync(resource("bnc-local.json"), "utf8"));
      expect(sha(JSON.stringify(data))).toBe(lock.bnc.sha256);
      expect(data.entries).toHaveLength(lock.bnc.entries);
      expect(localVocabulary().size).toBeGreaterThan(0);
    },
  );
});
