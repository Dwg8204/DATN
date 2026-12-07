import { GRADING_RELEASE } from "../grading-release";
import { regressionCases } from "./regression-cases";
import { evaluateRegression, Trial } from "./evaluate-regression";
import { replay } from "./replay-regression";

describe("secondary grading regression (offline)", () => {
  const trials = regressionCases.flatMap((c) =>
    ([1, 2, 3] as const).map((run) => ({ id: c.id, run, ...replay(c) })),
  );
  it.each(regressionCases)(
    "$id respects the task boundary and issue requirements",
    (c) => {
      const result = trials.find((r) => r.id === c.id)!;
      expect(result.score).toBeGreaterThanOrEqual(c.min ?? 0);
      expect(result.score).toBeLessThanOrEqual(c.max ?? 6);
      expect(result.issues).toEqual(expect.arrayContaining(c.issues ?? []));
    },
  );
  it("checks the rewrite order and three-run spread", () => {
    expect(evaluateRegression(GRADING_RELEASE, trials)).toMatchObject({
      cases: 19,
      stable: 19,
      trials: 57,
      failures: [],
    });
  });
  it("detects an unstable score, a collapsed ladder and a missed trap", () => {
    const altered: Trial[] = trials.map((t) => ({ ...t }));
    altered.find((r) => r.id === "ladder-B2")!.score = 0;
    altered.find((r) => r.id === "avoidance")!.issues = [];
    expect(evaluateRegression(GRADING_RELEASE, altered).failures).toEqual(
      expect.arrayContaining(["stability", "ladder run 1", "avoidance run 1"]),
    );
  });
  it("rejects partial, duplicate and mismatched-release runs", () => {
    expect(() => evaluateRegression("old", trials)).toThrow();
    expect(() =>
      evaluateRegression(GRADING_RELEASE, trials.slice(1)),
    ).toThrow();
    expect(() =>
      evaluateRegression(GRADING_RELEASE, [trials[1], ...trials.slice(1)]),
    ).toThrow();
  });
});
