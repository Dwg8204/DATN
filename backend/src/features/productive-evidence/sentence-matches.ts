export function sentenceMatches(text: string) {
  return text.matchAll(/[^.!?;\r\n]+[.!?;]*/gu);
}
