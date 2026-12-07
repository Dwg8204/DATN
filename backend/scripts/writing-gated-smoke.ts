import "reflect-metadata";
import "dotenv/config";
import { ConfigService } from "@nestjs/config";
import { GeminiProvider } from "../src/common/ai/providers/gemini.provider";
import { WritingAiConfig } from "../src/features/writing-assessment/writing-ai-config.service";
import { WritingAssessmentService } from "../src/features/writing-assessment/services/writing-assessment.service";
import { WritingAssessmentValidator } from "../src/features/writing-assessment/services/writing-assessment-validator.service";
import { writingFixture } from "../src/features/writing-assessment/testing/writing.fixture";

async function main() {
  const env = new ConfigService(process.env);
  const config = new WritingAiConfig(env);
  config.assertReady();
  const provider = new GeminiProvider(env);
  let count = 0;
  const service = new WritingAssessmentService(
    {
      generateStructured(request) {
        if (++count > 5) throw new Error("Request budget exceeded");
        console.log("Request", count, "at", Date.now() - started, "ms");
        return provider.generateStructured(request);
      },
    },
    new WritingAssessmentValidator(),
  );
  const { input } = writingFixture();
  const answers = [
    ["Alex", "Bristol", "Twenty", "Cycling", "Teacher"],
    [
      "Last Sunday I visited the club with my sister. We played chess and met two new members. I enjoyed the quiet room and hope to visit again soon.",
    ],
    [
      "I joined because a colleague recommended the club and I wanted to try a new hobby.",
      "Saturday afternoon works well because I finish work early and can take the bus directly to the club.",
      "I usually travel by bus. When the weather is fine, I cycle through the park instead.",
    ],
    [
      "Hi Sam, have you heard the club is closed? I was looking forward to seeing you this weekend. Shall we meet at the park instead? Let me know what time works for you. Alex",
      "Dear Manager, I am writing to ask when the club will reopen. Several members have arranged activities for next week and would appreciate an update. If the building remains closed, could we reserve a room at the library? I would be happy to contact the librarian on behalf of the group. Yours sincerely, Alex",
    ],
  ];
  input.parts.forEach((p, i) =>
    p.questions.forEach((q, j) => {
      q.response = answers[i][j];
      q.wordCount = q.response.split(/\s+/).length;
    }),
  );
  const started = Date.now();
  let next = started;
  try {
    const result = await service.assessByParts(
      input,
      config.snapshot("vi"),
      "synthetic",
      undefined,
      async (cache) => console.log("Validated parts", Object.keys(cache.parts)),
      async () => {
        const slot = next;
        next += config.minIntervalMs;
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, slot - Date.now())),
        );
      },
    );
    console.log(
      "Validated ratings",
      result.taskRatings?.map((r) => r.taskRating),
    );
  } finally {
    console.log("Total requests", count, "elapsedMs", Date.now() - started);
  }
}
main().catch((e) => {
  console.error(e.code, e.diagnostic, e.message, e.writingStage);
  process.exitCode = 1;
});
