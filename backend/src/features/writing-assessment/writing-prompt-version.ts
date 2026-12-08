export const PREVIOUS_WRITING_GATE_VERSION = 'writing-prompt-v6-evidence-gated';
export const WRITING_GATE_VERSION = 'writing-prompt-v8-grammar-evidence';
export const WRITING_SCALE_PROMPT_VERSION = 'writing-prompt-v5-aptis-scales';
export function usesWritingGate(version: string) {
  return version === WRITING_GATE_VERSION || version === PREVIOUS_WRITING_GATE_VERSION || version === "writing-prompt-v7-teacher-feedback";
}
export const TEACHER_FEEDBACK = `
Write learner-facing feedback as a teacher speaking directly to the learner (use “bạn” in Vietnamese).
Refer to the task by its meaning: the reply to a named speaker when the prompt explicitly names them,
the reply about the topic, or the informal/formal email. Never invent a speaker's name.
Keep question keys, passage IDs and issue codes exclusively in structured identifier fields.
In prose, explain what the learner communicated, cite their actual English wording where available,
and suggest one specific change when warranted. Keep errors distinct from optional improvements.
For example, if the prompt names Liam and the answer gives a breathing tip, write
“Bạn đã cho Liam một lời khuyên cụ thể. Hãy giải thích thêm khi nào bạn áp dụng cách đó.”
Use examples only when supported by this learner's answer. Keep each claim linked to its own evidence.
Avoid generic praise, mechanical task summaries and repeated comments across sections.`;
