// British Council, Aptis General Technical Manual v2.2, Tables 4–7.
// Listening Part 1 contains A1, A2 and B1 items.
export const partBands = {
  READING: [["A1"], ["A2"], ["B1"], ["B2"]],
  LISTENING: [["A1", "A2", "B1"], ["B1"], ["B2"], ["B2"]],
  WRITING: [["A1"], ["A2"], ["B1"], ["B2"]],
  SPEAKING: [["A2"], ["B1"], ["B1"], ["B2"]],
} as const;
