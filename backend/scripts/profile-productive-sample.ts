import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { plainRichText } from "../src/common/content/rich-text";
import {
  localVocabulary,
  measureResponse,
} from "../src/features/productive-evidence/productive-evidence";

// Inspect the first published source paper; the reference answers stay on this machine.
const root = resolve(__dirname, "../../experiments/aptis4success");
const catalog = JSON.parse(readFileSync(resolve(root, "index.json"), "utf8"));
const item = catalog.WRITING[0];
const paper = JSON.parse(readFileSync(resolve(root, item.file), "utf8"));
const section = paper.parts["2"] as string;
const prompt = /<li\b[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/.exec(section);
const answer =
  /<div class="text-\[16px\] leading-\[1\.75\][^"]*">([\s\S]*?)<\/div>/.exec(
    section,
  );
if (!prompt || !answer)
  throw Error("Published Writing Part 2 question or sample answer missing");
const index = localVocabulary();
const start = performance.now();
const result = measureResponse(
  plainRichText(prompt[1]),
  plainRichText(answer[1]),
  index,
);
console.log(
  JSON.stringify(
    {
      title: paper.title,
      url: paper.url,
      task: "W2",
      wordCount: result.wordCount,
      ...result.vocabulary,
      elapsedMs: performance.now() - start,
    },
    null,
    2,
  ),
);
