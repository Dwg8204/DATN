import PageLoader from "../../../components/common/PageLoader.jsx";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ui from "./StudyReview.module.css";
import RichTextContent from "../../../components/common/RichTextContent";
import AnswerExplanation from "../../../components/common/AnswerExplanation";
import { personalizationApi } from "../services/personalizationApi";
import { mistakeSections } from "../services/mistakePresentation";

import { useToast } from "../../../context/ToastContext";
import MistakeExplanation from "./MistakeExplanation";
import { useAskAssistant } from "../../ai-chatbot/services/useAskAssistant";

export default function MistakeReviewPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const [params] = useSearchParams();
  const askAssistant = useAskAssistant();
  const itemId = params.get("itemId");
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    if (itemId)
      personalizationApi
        .mistakes(itemId)
        .then((value) => {
          if (active) {
            setData(value);
            setError(false);
          }
        })
        .catch(() => {
          if (active) setError(true);
        });
    return () => {
      active = false;
    };
  }, [itemId]);
  const current = data?.itemId === itemId ? data : null;
  const finish = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await personalizationApi.markReviewed(itemId);
      showSuccess(t("personalization.reviewSaved"));
      navigate("/profile/dashboard");
    } catch {
      setError(true);
      showError(t("personalization.reviewFailed"));
    } finally {
      setBusy(false);
    }
  };
  const ask = (row) => askAssistant(t("chat.mistakeQuestion", { number: row.number }), {
    attemptId: current.attemptId, questionKey: row.key,
  });
  let number = 0;
  const parts = (current?.details ?? []).map((detail) => ({
    partNumber: detail.partNumber,
    sections: mistakeSections(detail).map((section) => ({
      ...section,
      rows: section.rows.map((row) => ({ ...row, number: ++number })),
    })),
  }));
  return (
    <div className={ui.page}>
      <div className={ui.wrap}>
        <Link className={ui.back} to="/profile/dashboard">
          ← {t("personalization.backPlan")}
        </Link>
        <h1>{t("personalization.mistakesTitle")}</h1>
        {error && (
          <p role="alert" className={ui.error}>
            {t("personalization.reviewFailed")}
          </p>
        )}
        {!itemId && <p>{t("personalization.chooseReview")}</p>}
        {itemId && !current && !error && <PageLoader />}
        {parts.map((detail) => (
          <section key={detail.partNumber}>
            <div className={ui.part}>
              <h2>
                {t(`personalization.skills.${current.component}`)} ·{" "}
                {t("common.part", { number: detail.partNumber })}
              </h2>
              <span>
                {t("personalization.reviewCount", {
                  count: detail.sections.reduce(
                    (sum, section) => sum + section.rows.length,
                    0,
                  ),
                })}
              </span>
            </div>
            {detail.sections.map((section) => (
              <section key={section.id}>
                {section.context && (
                  <div className={ui.context}>
                    <RichTextContent value={section.context} />
                  </div>
                )}
                {section.audioUrl && (
                  <audio controls preload="none" src={section.audioUrl} />
                )}
                {section.rows.map((row) => (
                  <article className={ui.question} key={row.key}>
                    <div className={ui.prompt}>
                      <h3>{row.number}</h3>
                      <RichTextContent value={row.prompt} />
                    </div>
                    {row.audioUrl && (
                      <audio controls preload="none" src={row.audioUrl} />
                    )}
                    <div className={ui.answers}>
                      <div>
                        <strong>×　{t("personalization.yourAnswer")}</strong>
                        <RichTextContent
                          value={row.selected ?? t("personalization.noAnswer")}
                        />
                      </div>
                      <div>
                        <strong>✓　{t("personalization.correctAnswer")}</strong>
                        <RichTextContent
                          value={
                            row.correct ??
                            t("personalization.answerUnavailable")
                          }
                        />
                      </div>
                    </div>
                    <AnswerExplanation
                      open
                      text={
                        row.outcome.explanation ||
                        t("personalization.noExplanation")
                      }
                    />
                    <div className={ui.help}>
                      <button onClick={() => ask(row)}>
                        {t("personalization.ask")}
                      </button>
                      {current.ragEnabled &&
                        ["INCORRECT", "SKIPPED"].includes(
                          row.outcome.outcome?.outcome,
                        ) && (
                          <MistakeExplanation
                            attemptId={current.attemptId}
                            questionKey={row.key}
                          />
                        )}
                    </div>
                  </article>
                ))}
              </section>
            ))}
          </section>
        ))}
        {current && (
          <div className={ui.end}>
            <button
              disabled={busy || current.done || !current.canMarkDone}
              onClick={finish}
            >
              {t(
                current.done
                  ? "personalization.reviewed"
                  : "personalization.markReviewed",
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
