export const paths = {
  GRAMMAR_VOCAB: 'grammar',
  READING: 'reading',
  LISTENING: 'listening',
  WRITING: 'writing',
  SPEAKING: 'speaking',
};
export function skillEditorUrl(skill, testId, setId) {
  const path = '/admin/tests/' + paths[skill] + '/' + testId + '/edit';
  return setId ? path + '?fullTest=' + encodeURIComponent(setId) : path;
}
