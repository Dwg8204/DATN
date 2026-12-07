import { GRADING_RELEASE } from "../grading-release";
import { regressionCases } from "./regression-cases";

export type Trial = {
  id: string;
  run: 1 | 2 | 3;
  score: number;
  issues: string[];
};
export function evaluateRegression(release: string, trials: Trial[]) {
  if (release !== GRADING_RELEASE) throw Error("Mismatched grading release");
  if (!Array.isArray(trials) || trials.length !== regressionCases.length * 3)
    throw Error("Expected three trials per case");
  const groups = new Map<string, Map<number, Trial>>();
  for (const trial of trials) {
    const c = regressionCases.find((c) => c.id === trial.id);
    const max =
      c?.part === 4 ? 6 : c?.skill === "WRITING" && c.part === 1 ? 3 : 5;
    if (
      !c ||
      ![1, 2, 3].includes(trial.run) ||
      !Number.isInteger(trial.score) ||
      trial.score < 0 ||
      trial.score > max ||
      !Array.isArray(trial.issues) ||
      trial.issues.some((i) => typeof i !== "string")
    )
      throw Error("Invalid trial " + trial.id);
    const group = groups.get(c.id) ?? new Map<number, Trial>();
    if (group.has(trial.run)) throw Error("Duplicate trial " + trial.id);
    group.set(trial.run, trial);
    groups.set(c.id, group);
  }
  const failures: string[] = [];
  let stable = 0;
  for (const c of regressionCases) {
    const rows = [...groups.get(c.id)!.values()];
    for (const row of rows) {
      if (
        row.score < (c.min ?? 0) ||
        row.score > (c.max ?? 6) ||
        c.issues?.some((i) => !row.issues.includes(i))
      )
        failures.push(c.id + " run " + row.run);
    }
    const scores = rows.map((r) => r.score);
    if (Math.max(...scores) - Math.min(...scores) <= 1) stable++;
  }
  for (const run of [1, 2, 3]) {
    const [a, b, c] = ["A2", "B1", "B2"].map(
      (level) => groups.get("ladder-" + level)!.get(run)!.score,
    );
    if (!(a < b && b < c)) failures.push("ladder run " + run);
  }
  if (stable / regressionCases.length < 0.95) failures.push("stability");
  return {
    release,
    cases: regressionCases.length,
    trials: trials.length,
    stable,
    failures,
  };
}
