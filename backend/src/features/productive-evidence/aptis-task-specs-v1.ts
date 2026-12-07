import { WRITING_TASK_SCALES } from "../writing-assessment/rubrics/aptis-writing-scales-v1";
import { SPEAKING_TASK_SCALES } from "../test-attempts/assessments/aptis-speaking-scales-v1";

const common = [
  "MEMORISED_OFF_TOPIC",
  "NO_MEANINGFUL_LANGUAGE",
  "PROMPT_COPY",
  "TEMPLATE_HEAVY",
];
const evidence = ["QUESTION_OFF_TOPIC", "GRAMMAR_TARGET_LEVEL_MISSING"];
const spoken = ["QUESTION_INADEQUATE", "PRON_STRAIN", "FLUENCY_PAUSING"];
const specs = {
  W1: [
    84,
    null,
    "K1",
    3,
    ["Five intelligible personal answers of 1–5 words each."],
    ["UNINTELLIGIBLE", "W1_MISSING_ANSWER"],
  ],
  W2: [
    85,
    "A2",
    "K1–K2",
    5,
    ["One on-topic form response of 20–30 words. Sentences required for 3+."],
    [
      ...evidence,
      "UNINTELLIGIBLE",
      "WORDS_PHRASES_ONLY",
      "GRAMMAR_BASIC_ERRORS_IMPEDE",
      "LEXIS_INSUFFICIENT",
      "LEXIS_BASIC_ONLY",
      "LEXIS_INAPPROPRIATE",
      "PUNCT_SPELLING",
      "COHESION_NONE",
      "Wx_LENGTH",
      "W2_NOT_SENTENCES",
    ],
  ],
  W3: [
    86,
    "B1",
    "K1–K3",
    5,
    [
      "Three chat replies of 30–40 words each. Address the wider perspective when asked. At least two adequate sentence-level answers for 3+.",
    ],
    [
      ...evidence,
      "QUESTION_INADEQUATE",
      "GRAMMAR_BASIC_ERRORS_IMPEDE",
      "GRAMMAR_COMPLEX_ERRORS",
      "LEXIS_INSUFFICIENT",
      "LEXIS_INAPPROPRIATE",
      "PUNCT_SPELLING",
      "COHESION_LIST",
      "Wx_LENGTH",
      "W3_NO_WIDER_PERSPECTIVE",
    ],
  ],
  W4: [
    87,
    "B2",
    "K4–K5",
    6,
    [
      "Respond to the notice and purpose in two registers: an informal email of 40–50 words and a formal email of 120–150 words. Demonstrate B2 grammar and cohesion across extended text (pp. 87–88).",
    ],
    [
      ...evidence,
      "GRAMMAR_COMPLEX_ERRORS",
      "LEXIS_INSUFFICIENT",
      "COHESION_SIMPLE_ONLY",
      "Wx_LENGTH",
      "W4_INFORMAL_IN_FORMAL",
      "W4_FORMAL_IN_INFORMAL",
      "W4_REGISTER_INCONSISTENT",
      "W4_SAME_REGISTER",
      "W4_MISSING_EMAIL",
      "W4_PURPOSE_NOT_ADDRESSED",
    ],
  ],
  S1: [
    80,
    "A2",
    "A1/A2",
    5,
    [
      "Three personal responses, 30 seconds each. Extend beyond isolated words or phrases; give sufficient content on at least two questions for 3+.",
    ],
    [
      ...evidence,
      ...spoken,
      "WORDS_PHRASES_ONLY",
      "GRAMMAR_BASIC_ERRORS_IMPEDE",
      "GRAMMAR_BASIC_ERRORS_SYSTEMATIC",
      "LEXIS_BASIC_ONLY",
      "LEXIS_INAPPROPRIATE",
    ],
  ],
  S2: [
    81,
    "B1",
    "B1",
    5,
    [
      "Describe one photo.",
      "Relate it to personal experience.",
      "Give a general opinion with reasons. Allow 45 seconds each; at least two adequate extended answers for 3+.",
    ],
    [
      ...evidence,
      ...spoken,
      "GRAMMAR_BASIC_ERRORS_SYSTEMATIC",
      "GRAMMAR_COMPLEX_ERRORS",
      "LEXIS_BASIC_ONLY",
      "LEXIS_INAPPROPRIATE",
      "COHESION_LIST",
      "COHESION_SIMPLE_ONLY",
      "S2_NO_PHOTO_DESCRIPTION",
      "S2_NO_PERSONAL_LINK",
      "S2_NO_OPINION_REASON",
      "S2S3_SINGLE_CLAUSE",
    ],
  ],
  S3: [
    82,
    "B1",
    "B1",
    5,
    [
      "Describe both photos.",
      "Compare or contrast.",
      "Give a preference or opinion. Allow 45 seconds each; at least two adequate extended answers for 3+.",
    ],
    [
      ...evidence,
      ...spoken,
      "GRAMMAR_BASIC_ERRORS_SYSTEMATIC",
      "GRAMMAR_COMPLEX_ERRORS",
      "LEXIS_BASIC_ONLY",
      "LEXIS_INAPPROPRIATE",
      "COHESION_LIST",
      "COHESION_SIMPLE_ONLY",
      "S2S3_SINGLE_CLAUSE",
      "S3_ONE_PICTURE_ONLY",
      "S3_NO_COMPARISON",
      "S3_NO_OPINION_PREFERENCE",
    ],
  ],
  S4: [
    83,
    "B2",
    "B2",
    6,
    [
      "Describe a personal experience.",
      "Explain your impression or opinion.",
      "Discuss wider implications. One coherent two-minute turn covering at least two questions for 3+. The photo is contextual.",
    ],
    [
      ...evidence,
      ...spoken,
      "GRAMMAR_COMPLEX_ERRORS",
      "LEXIS_INSUFFICIENT",
      "COHESION_SIMPLE_ONLY",
      "S4_QUESTION_MISSED",
      "S4_NO_PERSONAL_EXPERIENCE",
      "S4_NO_OPINION",
      "S4_NO_ABSTRACT_DISCUSSION",
      "S4_NOT_LONG_TURN",
      "S4_SHORT_TURN",
      "S4_DESCRIBES_PHOTO",
    ],
  ],
} as const;
export type ProductiveTask = keyof typeof specs;
export function taskSpec(task: ProductiveTask) {
  const [page, targetGrammar, expectedLexis, maximum, instructions, issues] =
    specs[task];
  const scales = task.startsWith("W")
    ? WRITING_TASK_SCALES
    : SPEAKING_TASK_SCALES;
  const scale = scales[Number(task[1]) as keyof typeof scales];
  return {
    version: "aptis-task-specs-v1",
    task,
    page,
    targetGrammar,
    expectedLexis,
    maximum,
    instructions,
    issues: [...common, ...issues],
    areas: scale
      .split("Areas assessed:")[1]
      .split(/\s+\d\s*\n/)[0]
      .replace(/\s+/g, " ")
      .trim(),
    scale,
  };
}
