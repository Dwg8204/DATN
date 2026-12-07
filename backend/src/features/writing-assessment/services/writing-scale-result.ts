import { WritingAssessment } from "../contracts/writing-assessment-output";
import {
  fullProductiveEstimate,
  scaleQualityFlags,
  taskDescriptors,
} from "../../test-attempts/policies/aptis-productive-scale";

export function applyWritingScale(input: WritingAssessment) {
  const writing = { ...input, cefr: { ...input.cefr } };
  const ratings = writing.taskRatings;
  const estimate =
    ratings && writing.scope === "FULL_SKILL"
      ? fullProductiveEstimate("WRITING", ratings)
      : undefined;
  const partScores = ratings?.map((row) => ({
    partNumber: row.partNumber,
    score: row.taskRating,
    maxScore: taskDescriptors("WRITING", row.partNumber).length - 1,
  }));
  if (estimate) {
    writing.aiCefrOpinion = writing.cefr.level;
    writing.qualityFlags = scaleQualityFlags(
      estimate.estimatedCefr,
      writing.aiCefrOpinion,
    );
    if (writing.aiCefrOpinion !== estimate.estimatedCefr) {
      writing.cefr.rationale =
        writing.feedbackLocale === "vi"
          ? "Mức CEFR được quy đổi từ điểm từng Part theo thang ước tính AptiMate."
          : "The CEFR estimate is calculated from the individual task ratings using the AptiMate scale.";
    }
    if (estimate.estimatedCefr) writing.cefr.reason = null;
    writing.cefr.level = estimate.estimatedCefr;
    writing.cefr.status = estimate.estimatedCefr
      ? "ESTIMATED"
      : "INSUFFICIENT_EVIDENCE";
  }
  if (ratings?.some((row) => row.flags)) {
    writing.qualityFlags = [
      ...new Set([
        ...(writing.qualityFlags ?? []),
        ...ratings.flatMap((row) => row.flags ?? []),
      ]),
    ];
    writing.details = {
      parts: writing.details.parts.map((part) => {
        const rating = ratings.find(
          (row) => row.partNumber === part.partNumber,
        );
        if (!rating?.flags) return part;
        return {
          ...part,
          overview: rating.rationale + " " + part.overview,
          suggestions: rating.strategy
            ? [...part.suggestions, rating.strategy.text]
            : part.suggestions,
          questions: part.questions.map((q) => ({
            ...q,
            taskIssues: [
              ...q.taskIssues,
              ...(rating.issues ?? [])
                .filter((i) => i.questionKey === q.questionKey)
                .map((i) => i.reason),
            ],
          })),
        };
      }),
    };
  }
  if (ratings?.some((row) => row.reviewRequired)) {
    writing.qualityFlags = [
      ...(writing.qualityFlags ?? []),
      "EVIDENCE_UNVERIFIED",
    ];
    const notice =
      writing.feedbackLocale === "vi"
        ? "Điểm tạm tính, cần rà soát dẫn chứng ngữ pháp."
        : "Provisional score pending grammar evidence review.";
    writing.summary = {
      ...writing.summary,
      overallComment: notice + " " + writing.summary.overallComment,
    };
  }
  return {
    writing,
    score: estimate?.score ?? partScores?.[0]?.score ?? null,
    maxScore: estimate?.maxScore ?? partScores?.[0]?.maxScore ?? null,
    partScores,
  };
}
