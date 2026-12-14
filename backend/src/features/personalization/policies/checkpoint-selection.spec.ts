import {
  checkpointParts,
  readCycleDecision,
  selectCheckpointPaper,
} from "./checkpoint-selection";
const decision = readCycleDecision({
  version: "cycle-rules-v1",
  decidedAt: "2026-12-08T00:00:00Z",
  basedOnWeek: 1,
  focusSkills: [
    { component: "WRITING", reason: "focus" },
    { component: "READING", reason: "focus" },
  ],
  focusParts: [
    { component: "WRITING", part: 2, mode: "STANDARD", reason: "focus" },
    { component: "WRITING", part: 3, mode: "STANDARD", reason: "focus" },
    { component: "READING", part: 3, mode: "STANDARD", reason: "focus" },
  ],
  maintenanceSkills: ["LISTENING", "SPEAKING"],
});
it("retains a single productive focus and rotates objective maintenance", () => {
  const parts = checkpointParts(decision, 2, new Set(["READING:3"]));
  expect(parts.map((p) => p.component + ":" + p.part)).toEqual([
    "WRITING:2",
    "LISTENING:2",
  ]);
});
it("uses a new paper before a reuse and falls back to the least recently submitted paper", () => {
  const used = [
    { id: "recent", lastSubmitted: new Date("2026-11-01") },
    { id: "oldest", lastSubmitted: new Date("2026-03-01") },
  ];
  expect(
    selectCheckpointPaper([...used, { id: "fresh", lastSubmitted: null }]),
  ).toEqual({ id: "fresh", reused: false });
  expect(selectCheckpointPaper(used)).toEqual({ id: "oldest", reused: true });
  expect(selectCheckpointPaper([])).toBeNull();
});
