import { readFileSync } from "node:fs";
import { GRADING_RELEASE } from "../src/features/productive-evidence/grading-release";
import { regressionCases } from "../src/features/productive-evidence/testing/regression-cases";
import { evaluateRegression } from "../src/features/productive-evidence/testing/evaluate-regression";
import { replay } from "../src/features/productive-evidence/testing/replay-regression";

function main() {
  const [mode, path, ...extra] = process.argv.slice(2);
  if (extra.length || (mode !== "evaluate" && path))
    throw Error("Use offline, cases, or evaluate <results.json>");
  if (mode === "cases") {
    console.log(
      JSON.stringify(
        { release: GRADING_RELEASE, cases: regressionCases },
        null,
        2,
      ),
    );
    return;
  }
  if (mode === "evaluate" && path) {
    const file = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
    const report = evaluateRegression(file.release, file.trials);
    console.log(JSON.stringify(report, null, 2));
    if (report.failures.length) process.exitCode = 1;
    return;
  }
  if (mode !== "offline")
    throw Error("Use offline, cases, or evaluate <results.json>");
  const trials = regressionCases.flatMap((c) =>
    ([1, 2, 3] as const).map((run) => ({ id: c.id, run, ...replay(c) })),
  );
  const report = evaluateRegression(GRADING_RELEASE, trials);
  console.log(
    JSON.stringify(
      {
        mode: "deterministic-replay",
        modelStability: null,
        ...report,
        results: trials.filter((t) => t.run === 1),
      },
      null,
      2,
    ),
  );
  if (report.failures.length) process.exitCode = 1;
}
main();
