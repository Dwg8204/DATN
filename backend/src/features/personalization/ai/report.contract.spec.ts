import {
  ReportJob,
  reportPromptInput,
  validateWeeklyContent,
  WeeklyContent,
  resolveAiItems,
} from "./report.contract";
import { buildLearnerSnapshot } from "../policies/learner-snapshot";
import { reportSnapshot } from "./report.contract";

const snapshot = buildLearnerSnapshot(
  "private-user",
  null,
  { kind: "GOAL" },
  new Date("2026-10-01T00:00:00Z"),
  {
    attempts: [],
    scoredAttempts: [],
    reviewDates: [],
    learningCount: 20,
    mistakes: [],
    planItems: [],
  },
  "Asia/Bangkok",
);
export const fixtureJob = (): ReportJob => ({
  snapshotVersion: 1,
  learner: reportSnapshot({ ...snapshot, inputHash: "fixture" }, 0),
  promptVersion: "test",
  plan: {
    weekIndex: 1,
    startsOn: "2026-10-01",
    endsOn: "2026-10-03",
    days: 3,
    requiredPace: 2,
    remainingTests: 6,
  },
  candidates: [
    {
      candidateId: "c1",
      activityType: "TEST",
      testId: "private-test",
      component: "READING",
      purpose: "PRACTICE",
      title: "private-title",
    },
    {
      candidateId: "c4",
      activityType: "TEST",
      testId: "private-test-2",
      component: "READING",
      purpose: "PRACTICE",
      title: "private-title",
    },
    { candidateId: "c2", activityType: "VOCAB_REVIEW", targetCount: 20 },
    {
      candidateId: "c3",
      activityType: "MISTAKE_REVIEW",
      sourceAttemptId: "private-attempt",
      component: "READING",
      questionKeys: ["p1:q1", "p1:q2", "p1:q3"],
    },
  ],
});
const good = (): WeeklyContent => ({
  report: {
    statusEcho: "ON_TRACK",
    bandClaim: "NONE",
    headline: "Tiếp tục luyện tập",
    narrative: "Hãy duy trì thói quen học tập.",
    wins: [],
    nextSteps: ["Ôn lại các phần còn yếu."],
  },
  plan: {
    items: [1, 2, 3].flatMap((dayIndex) =>
      ["c1", "c4"].map((candidateId) => ({
        dayIndex,
        candidateId,
        targetCount: 1,
        reason: "Duy trì tiến độ học tập.",
      })),
    ),
  },
});

describe("weekly AI contract", () => {
  it("accepts a combined report and bounded plan", () => {
    expect(validateWeeklyContent(good(), "WEEKLY", fixtureJob())).toEqual(
      good(),
    );
  });
  it("accepts PLAN_START without report and requires cumulative text for MIDTERM", () => {
    expect(
      validateWeeklyContent({ plan: good().plan }, "PLAN_START", fixtureJob()),
    ).toBeDefined();
    expect(() =>
      validateWeeklyContent(good(), "MIDTERM", fixtureJob()),
    ).toThrow();
    const content = good();
    content.report!.progressSoFar = "Tiếp tục học để có thêm dữ liệu.";
    expect(
      validateWeeklyContent(content, "MIDTERM", fixtureJob()),
    ).toBeDefined();
  });
  it.each([
    (c: WeeklyContent) => {
      c.plan.items[0].candidateId = "invented";
    },
    (c: WeeklyContent) => {
      c.plan.items[0].dayIndex = 4;
    },
    (c: WeeklyContent) => {
      c.plan.items.push(
        ...Array.from({ length: 3 }, () => ({ ...c.plan.items[0] })),
      );
    },
    (c: WeeklyContent) => {
      c.plan.items[0].targetCount = 2;
    },
    (c: WeeklyContent) => {
      c.report!.narrative = "Bạn đã hoàn thành 999 bài.";
    },
    (c: WeeklyContent) => {
      c.report!.narrative = "từ ".repeat(121);
    },
    (c: WeeklyContent) => {
      c.plan.items[0].reason = "từ ".repeat(21);
    },
    (c: WeeklyContent) => {
      c.plan.items.push({
        dayIndex: 1,
        candidateId: "c2",
        targetCount: 10,
        reason: "Ôn từ vựng.",
      });
    },
    (c: WeeklyContent) => {
      c.plan.items.push({
        dayIndex: 1,
        candidateId: "c3",
        targetCount: 2,
        reason: "Ôn câu sai.",
      });
    },
  ])("rejects invalid output %#", (change) => {
    const content = good();
    change(content);
    expect(() =>
      validateWeeklyContent(content, "WEEKLY", fixtureJob()),
    ).toThrow();
  });
  it("sends public titles and retrieval facts without database IDs or question keys", () => {
    const prompt = JSON.stringify(reportPromptInput("MIDTERM", fixtureJob()));
    expect(prompt).not.toMatch(
      /private-user|private-test|private-attempt|testId|sourceAttemptId|questionKeys|p1:q1/,
    );
    expect(prompt).toContain('"isMidterm":true');
    expect(prompt).toContain('"title":"private-title"');
  });
  it("validates retrieval claims against the selected candidate and persists its trace", () => {
    const job = fixtureJob();
    job.plan = { ...job.plan, days: 1, requiredPace: 1, remainingTests: 1 };
    job.candidates = [{ ...job.candidates[0], tier: 1, matchCount: 3,
      retrieval: { tier: 1, matchCount: 3, matchedTopics: ['Conditionals'] } }];
    const content: WeeklyContent = { plan: { items: [{ dayIndex: 1, candidateId: 'c1', targetCount: 1, reason: 'Tương tự 3 câu sai' }] } };
    expect(() => validateWeeklyContent(content, 'PLAN_START', job)).not.toThrow();
    expect(resolveAiItems(content, job)[0].retrieval).toEqual(job.candidates[0].retrieval);
    content.plan.items[0].reason = 'Tương tự 2 câu sai';
    expect(() => validateWeeklyContent(content, 'PLAN_START', job)).toThrow();
    job.candidates[0].matchCount = 0;
    content.plan.items[0].reason = 'Cùng dạng câu hỏi';
    expect(() => validateWeeklyContent(content, 'PLAN_START', job)).toThrow();
  });
  it("requires practice after reaching the test target", () => {
    const job = fixtureJob();
    job.plan.remainingTests = 0;
    job.plan.requiredPace = 0;
    expect(() =>
      validateWeeklyContent({ plan: { items: [] } }, "PLAN_START", job),
    ).toThrow();
  });
});

it("rejects repeating a test before exhausting available tests", () => {
  const value = good();
  value.plan.items[1].candidateId = "c1";
  expect(() => validateWeeklyContent(value, "WEEKLY", fixtureJob())).toThrow();
});
it("accepts a feasible pace when the catalog has only one test", () => {
  const job = fixtureJob();
  job.candidates = job.candidates.filter((c) => c.candidateId !== "c4");
  const value = good();
  value.plan.items = value.plan.items.filter((c) => c.candidateId === "c1");
  expect(() => validateWeeklyContent(value, "WEEKLY", job)).not.toThrow();
});

it("allows a nearly finished goal without forcing every skill", () => {
  const job = fixtureJob();
  job.plan.remainingTests = 1;
  job.candidates.push({
    candidateId: "c5",
    activityType: "TEST",
    testId: "listening-test",
    component: "LISTENING",
    purpose: "PRACTICE",
    title: "",
  });
  const value = good();
  value.plan.items = value.plan.items.slice(0, 1);
  expect(() => validateWeeklyContent(value, "WEEKLY", job)).not.toThrow();
});

it("preserves each placement on its own first day, without reserving regular repetition slots", () => {
  const job = fixtureJob();
  job.plan.requiredPace = 1;
  job.plan.remainingTests = 3;
  job.candidates = ["GRAMMAR_VOCAB", "READING", "LISTENING"].map(
    (component, i) => ({
      candidateId: "p" + i,
      activityType: "TEST",
      testId: "placement" + i,
      component: component as "READING",
      purpose: "PLACEMENT",
      title: "",
    }),
  );
  const value: WeeklyContent = {
    plan: {
      items: job.candidates.map((c, i) => ({
        candidateId: c.candidateId,
        dayIndex: i + 1,
        targetCount: 1,
        reason: "PLACEMENT",
      })),
    },
  };
  expect(() => validateWeeklyContent(value, "PLAN_START", job)).not.toThrow();
  for (const change of [
    (v: WeeklyContent) => {
      v.plan.items.pop();
    },
    (v: WeeklyContent) => {
      v.plan.items[1].dayIndex = 1;
    },
    (v: WeeklyContent) => {
      v.plan.items[0].reason = "Practice";
    },
    (v: WeeklyContent) => {
      v.plan.items.push({ ...v.plan.items[0], dayIndex: 3 });
    },
  ]) {
    const bad = structuredClone(value);
    change(bad);
    expect(() => validateWeeklyContent(bad, "PLAN_START", job)).toThrow();
  }
  expect(JSON.stringify(reportPromptInput("PLAN_START", job))).toContain(
    "PLACEMENT",
  );
});

it('reports FULL_TEST_PACE when five units exceed the remaining goal',()=>{
 const job=fixtureJob();job.plan.remainingTests=4;
 job.candidates=[{candidateId:'full',activityType:'TEST',testId:'set',component:'FULL_TEST',purpose:'EXAM',title:'Full Test'}];
 const content:WeeklyContent={plan:{items:[{dayIndex:1,candidateId:'full',targetCount:1,reason:'Luyện tập'}]}};
 try {validateWeeklyContent(content,'PLAN_START',job)}catch(error){expect(JSON.stringify(error)).toContain('FULL_TEST_PACE');return}
 throw new Error('Expected the Full Test pace limit');
});

it('v9 truyền nguyên điểm máy chủ, có Full Test và từ chối AI tự ghi số điểm',()=>{
  const old=fixtureJob();
  expect(reportPromptInput('WEEKLY',old)).not.toHaveProperty('cycle');
  const job:ReportJob={...old,promptVersion:'personal-weekly-v9',cycle:{
    version:'cycle-progress-v1',target:'B2',status:'INSUFFICIENT_DATA',decision:null,week:1,checkpoint:null,
    thresholds:{READING:38},baseline:null,history:[],measurement:null,reachedAt:null,
    fullTests:[{id:'private-attempt',submittedAt:'2026-12-07T00:00:00Z',status:'ASSISTED',components:[],comparisonWeek:1}]
  }};
  const prompt=reportPromptInput('WEEKLY',job);
  expect(prompt.cycle?.fullTests[0]).toMatchObject({status:'ASSISTED'});
  expect(JSON.stringify(prompt.cycle)).not.toContain('private-attempt');
  expect(validateWeeklyContent(good(),'WEEKLY',job)).toBeDefined();
  const invented=good();
  invented.report!.headline='Bạn đã tăng 9 điểm.';
  expect(()=>validateWeeklyContent(invented,'WEEKLY',job)).toThrow();
});

it('v9 chỉ cho AI viết "đã đạt mục tiêu" khi xét CEFR từng kỹ năng là REACHED',()=>{
  const base=fixtureJob();
  const cycle={version:'cycle-progress-v1' as const,target:'B2' as const,decision:null,week:1,checkpoint:null,
    thresholds:{READING:38},baseline:null,history:[],measurement:null,reachedAt:null,fullTests:[]};
  const learner={...base.learner,band:{...base.learner.band,overallEstimate:'B2',target:'B2' as const}};
  const claim=()=>{const c=good();c.report!.bandClaim='TARGET_REACHED';return c;};
  const notReached:ReportJob={...base,learner,promptVersion:'personal-weekly-v9',cycle:{...cycle,status:'NOT_REACHED'}};
  expect(reportPromptInput('WEEKLY',notReached).validationContext.bandTargetStatus).toBe('NOT_REACHED');
  expect(()=>validateWeeklyContent(claim(),'WEEKLY',notReached)).toThrow();
  const reached:ReportJob={...notReached,cycle:{...cycle,status:'REACHED'}};
  expect(validateWeeklyContent(claim(),'WEEKLY',reached)).toBeDefined();
});

it('v9 không chặn nhầm số thứ tự Part khi chặn AI tự ghi điểm',()=>{
  const base=fixtureJob();
  const job:ReportJob={...base,promptVersion:'personal-weekly-v9',cycle:{version:'cycle-progress-v1',target:'B2',status:'INSUFFICIENT_DATA',
    decision:null,week:1,checkpoint:null,thresholds:{READING:38},baseline:null,history:[],measurement:null,reachedAt:null,fullTests:[]}};
  const parts=good();
  parts.report!.headline='Luyện tiếp Part 3,4 và Part 1 + Part 2.';
  const issues=(value:WeeklyContent)=>{try{validateWeeklyContent(value,'WEEKLY',job);return ''}catch(e){return JSON.stringify(e)}};
  expect(issues(parts)).not.toContain('CYCLE_NUMBERS_RENDERED_BY_SERVER');
  const score=good();
  score.report!.headline='Reading đạt 31,4 điểm.';
  expect(issues(score)).toContain('CYCLE_NUMBERS_RENDERED_BY_SERVER');
});
