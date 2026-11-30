import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { TestAttemptContext } from "../test-attempts/context/testAttemptContextStore";
export function useSectionSubmit() {
  const attempt = useContext(TestAttemptContext),
    { t } = useTranslation(),
    [params] = useSearchParams();
  if (!attempt?.attempt?.fullTestSessionId) return null;
  const missing = (attempt.paper?.items ?? []).filter((item) => {
    const answer = attempt.answers[item.key];
    return !answer || (answer.kind === "TEXT" && !answer.text?.trim());
  }).length;
  return {
    title: t(
      "fullTest." +
        (params.get("finalSection") === "true" ? "finishAll" : "submitSection"),
    ),
    message: t("fullTest.unanswered", { count: missing }),
  };
}
