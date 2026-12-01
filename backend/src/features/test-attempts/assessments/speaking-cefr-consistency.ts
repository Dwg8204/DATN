export const SPEAKING_COMPLETION_RULES = `
FULL-TEST COMPLETION POLICY:
The server's mode/assessmentScope is authoritative. mode=full stays a FULL test even when answers are skipped; never describe it as a single-Part attempt.
Return responses for exactly responseKeys (recorded audio) only. Do NOT put skippedKeys in responses; discuss skipped tasks in partFeedback and cefrReason.
For full tests with at least one ASSESSED spoken response, provide a conservative provisional CEFR from the actual assessable speech; do not withhold CEFR solely because one or more questions or Parts are skipped.
Use null only when no speech can genuinely be assessed (all NO_SPEECH/INSUFFICIENT_EVIDENCE). Do not invent assessable speech to meet this rule.
Provide an independent CEFR opinion only for comparison. The server computes the displayed band and score from Appendix H taskRatings.
Explain incomplete evidence in the feedback. Score each task holistically, including all relevant responses, without inventing audio for skipped questions.
For Part-only practice keep estimatedCefr=null, without claiming whole-test CEFR. All estimates are practice estimates, not certified Aptis results.`;
