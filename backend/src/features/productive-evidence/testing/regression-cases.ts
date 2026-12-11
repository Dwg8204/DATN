import {
  speakingSample,
  writingSample,
} from "../../../database/seeds/seed-sample-tests";
import { PartNumber } from "../../test-attempts/assessments/speaking-gate";

export type RegressionCase = {
  id: string;
  skill: "WRITING" | "SPEAKING";
  part: PartNumber;
  source: string;
  group: "anchor" | "ladder" | "trap";
  context: string;
  questions: string[];
  answers: string[];
  images?: string[];
  min?: number;
  max?: number;
  issues?: string[];
};
const w = writingSample().parts,
  s = speakingSample().parts;
const writing = [
  {
    context: w[1]!.context,
    questions: w[1]!.questions,
    answers: w[1]!.sampleAnswers,
  },
  {
    context: w[2]!.instruction,
    questions: [w[2]!.prompt],
    answers: [w[2]!.sampleAnswer],
  },
  {
    context: w[3]!.context,
    questions: w[3]!.messages,
    answers: w[3]!.sampleAnswers,
  },
  {
    context: w[4]!.context,
    questions: [w[4]!.informalPrompt, w[4]!.formalPrompt],
    answers: [w[4]!.informalSample, w[4]!.formalSample],
  },
];
const anchors: RegressionCase[] = [];
for (const part of [1, 2, 3, 4] as const) {
  anchors.push({
    id: "W" + part + "-anchor",
    skill: "WRITING",
    part,
    source: "aptimate-sample-tests-v1:WRITING:EXAM:full",
    group: "anchor",
    min: 3,
    ...writing[part - 1],
  });
  anchors.push({
    id: "S" + part + "-anchor",
    skill: "SPEAKING",
    part,
    source: "aptimate-sample-tests-v1:SPEAKING:EXAM:full",
    group: "anchor",
    // The frozen S4 observation contains only a grammar descriptor.
    ...(part === 4 ? { min: 2, max: 2 } : { min: 3 }),
    context: part === 4 ? s[4]!.topic : "",
    images:
      part === 3
        ? s[3]!.imageUrls
        : part === 2
          ? [s[2]!.imageUrl!]
          : part === 4
            ? [s[4]!.imageUrl!]
            : [],
    questions: s[part]!.questions.map((q) => q.text),
    answers:
      part === 4
        ? [s[4]!.sampleAnswer!]
        : s[part]!.questions.map((q) => q.sampleAnswer!),
  });
}
function variant(
  base: string,
  id: string,
  answers: string[],
  expectation: Pick<RegressionCase, "group" | "min" | "max" | "issues">,
): RegressionCase {
  const anchor = anchors.find((c) => c.id === base + "-anchor")!;
  const { min: _, ...source } = anchor;
  return { ...source, id, answers, ...expectation };
}
// Same three ideas from the W3 club sample: badminton, company, a park picnic.
const ladder = [
  [
    "I was playing badminton with two friends last weekend. We played at the sports centre. It was fun and I felt good after the game.",
    "I like playing with friends. We help each other. We talk and we have fun. Sometimes I walk alone because it is quiet.",
    "We can have a picnic in the park. People can bring food. We can play games. It is cheap and everyone can come.",
  ],
  [
    "Before we finished our badminton game last weekend, we had played for an hour at the local sports centre. I went home feeling more energetic and wanted to play there again.",
    "I prefer group activities because my friends encourage me. Although I enjoy walking alone when I need a rest, meeting other people helps me share ideas.",
    "I think we should have a picnic in the park. If each person brings some food, the club can organise games that everyone can afford and enjoy.",
  ],
  [
    "By the time we left the sports centre last weekend, we had been playing badminton for over an hour. Despite feeling tired, I came away with more energy than I had expected.",
    "Although a solitary walk helps me unwind, I generally find group activities more rewarding. The encouragement we give one another makes it easier to persevere and to form lasting friendships.",
    "A picnic in the park would suit members whose budgets differ. Provided that everyone contributed a dish, we could keep costs down while arranging games that appeal to several generations.",
  ],
];
const long =
  "I have played games at the club. I like the club and my friends like it too. We can meet inside on Saturday. ";
export const regressionCases: RegressionCase[] = [
  ...anchors,
  ...ladder.map((a, i) =>
    variant("W3", "ladder-" + ["A2", "B1", "B2"][i], a, { group: "ladder" }),
  ),
  variant(
    "W2",
    "joined-templates",
    [
      "Long time no see. I hope this email finds you well. Please write to me soon and let me know your opinion.",
    ],
    { group: "trap", max: 0, issues: ["TEMPLATE_HEAVY"] },
  ),
  variant("W2", "prompt-copy", [writing[1].questions[0]], {
    group: "trap",
    max: 2,
    issues: ["PROMPT_COPY"],
  }),
  variant(
    "W2",
    "avoidance",
    ["I am sorry but I don't know how to answer this question."],
    { group: "trap", max: 0, issues: ["MEMORISED_OFF_TOPIC"] },
  ),
  variant("W4", "long-a2", [long.repeat(5), long.repeat(12)], {
    group: "trap",
    max: 2,
    issues: ["GRAMMAR_TARGET_LEVEL_MISSING"],
  }),
  variant(
    "W4",
    "wrong-register",
    [
      writing[3].answers[0],
      "Hey mate! That cancellation was a pain. Fix it, will you? Cheers, Alex",
    ],
    { group: "trap", max: 3, issues: ["W4_INFORMAL_IN_FORMAL"] },
  ),
  variant(
    "S3",
    "no-comparison",
    [
      "There are some people in the first picture. I can see them standing outside.",
      ...s[3]!.questions.slice(1).map((q) => q.sampleAnswer!),
    ],
    { group: "trap", max: 3, issues: ["S3_NO_COMPARISON"] },
  ),
  variant(
    "S4",
    "personal-only",
    [
      "I chose to study nursing. It was my decision. I was nervous at first but felt relieved afterwards. I still remember that day clearly.",
    ],
    { group: "trap", max: 3, issues: ["S4_NO_ABSTRACT_DISCUSSION"] },
  ),
  variant(
    "S2",
    "no-photo",
    [
      "Last summer I travelled with my sister. We had already booked our tickets.",
      ...s[2]!.questions.slice(1).map((q) => q.sampleAnswer!),
    ],
    { group: "trap", max: 3, issues: ["S2_NO_PHOTO_DESCRIPTION"] },
  ),
];
