import { useUiTranslation } from "../../i18n/useUiTranslation.jsx";
import { ChevronDown } from "lucide-react";
import InfoTooltip from "../../components/common/InfoTooltip";
import { useAskAssistant } from "../ai-chatbot/services/useAskAssistant";
import SkillIcon from "../../components/common/SkillIcon";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { normalizeApiError } from "../../services/apiError";
import api from "../../services/api";
import ResultBackButton from "../../components/common/ResultBackButton";
import { AttemptPageState } from "../test-attempts/components/AttemptPageState";
import { useAssessmentPolling } from "../test-attempts/hooks/useAssessmentPolling";
import { formatDuration } from "../test-attempts/utils/attemptTime";
import layout from "./FullTestResults.module.css";
import Confirmation from "./Confirmation";
import { listUrl, sections, useLabels } from "./model";

const resultApi = {
  result: async (id, signal) =>
    (await api.get("/full-tests/sessions/" + id + "/result", { signal })).data,
};
export default function FullTestResults() {
  const ui = useUiTranslation();
  const askAssistant = useAskAssistant();
  const { id } = useParams(),
    { t, i18n } = useTranslation(),
    { skill, label } = useLabels();
  const tr = (key) => t("fullTestResult." + key);
  const { data, error, loading, paused, refresh } = useAssessmentPolling(
    id,
    resultApi,
    "FULL_TEST",
  );
  const [retake, setRetake] = useState(false);
  const [retrying, setRetrying] = useState(null),
    [retryError, setRetryError] = useState("");
  async function retry(row) {
    setRetrying(row.attemptId);
    setRetryError("");
    try {
      const path =
        row.component === "SPEAKING"
          ? "/speaking-grading/" + row.attemptId + "/full-test-retry"
          : "/" +
            (data.purpose === "PRACTICE"
              ? "practice-attempts"
              : "test-attempts") +
            "/" +
            row.attemptId +
            "/assessment/retry";
      await api.post(path, {});
      refresh();
    } catch (e) {
      setRetryError(normalizeApiError(e).message);
    } finally {
      setRetrying(null);
    }
  }
  if (!data)
    return (
      <AttemptPageState
        loading={loading}
        error={error}
        backHref="/full-test/overview"
      />
    );
  const { result, progress, purpose } = data;
  const format = (n) =>
    n == null
      ? "…"
      : n.toLocaleString(i18n.language, { maximumFractionDigits: 2 });
  const selection = {
    source: progress.source,
    components: progress.order.map((key) => progress.components[key]),
    setTestId: progress.set?.testId,
  };
  const core = "GRAMMAR_VOCAB";
  const orderedKeys = progress.order.filter(
    (key) =>
      !progress.endedEarly ||
      result.components.some((row) => row.component === key),
  );
  const headings = ["part", "score", "band", "duration", "status", "actions"];
  return (
    <div className={layout.page}>
      <div className={layout.content}>
        <header className={layout.heading}>
          <span>
            {label(purpose)}　/　{tr("heading")}
          </span>
          <h1>{progress.set ? progress.title : label("overview")}</h1>
          {data.submittedAt && (
            <p>
              {t("fullTestResult.submitted", {
                date: new Date(data.submittedAt).toLocaleDateString(
                  i18n.language,
                ),
              })}
            </p>
          )}
        </header>
        <div className={layout.summary}>
          <section className={layout.bandCard}>
            <h2>{tr("estimate")}</h2>
            <div className={layout.bandReading}>
              <strong>{result.overallCefr ?? "—"}</strong>
              <div>
                <b
                  role="status"
                  className={
                    result.status === "COMPLETE" && !progress.endedEarly
                      ? layout.ready
                      : undefined
                  }
                >
                  {progress.endedEarly
                    ? label("endedEarlyResult")
                    : tr(result.status)}
                </b>
                {result.levelAverage != null && (
                  <small>
                    {tr("average")} {format(result.levelAverage)}
                  </small>
                )}
              </div>
            </div>
            <div className={layout.bandScale}>
              {["A1", "A2", "B1", "B2", "C"].map((band) => (
                <span
                  key={band}
                  aria-current={
                    band === result.overallCefr ? "true" : undefined
                  }
                >
                  {band}
                </span>
              ))}
            </div>
            <small>{tr("scale")}</small>
          </section>
          <section className={layout.scoreCard}>
            <header>
              <h2>{tr("total")}</h2>
              {result.total.shown && (
                <strong>{format(result.total.score)} / 200</strong>
              )}
            </header>
            {result.components
              .filter((row) => row.component !== core)
              .map((row) => (
                <div className={layout.scoreRow} key={row.component}>
                  <span>{skill(row.component)}</span>
                  <div className={layout.track} aria-hidden="true">
                    <i style={{ width: (row.scaleScore ?? 0) * 2 + "%" }} />
                    {data.cutScores?.[row.component]?.map((cut) => (
                      <b key={cut} style={{ left: cut * 2 + "%" }} />
                    ))}
                  </div>
                  <span>{format(row.scaleScore)} / 50</span>
                </div>
              ))}
            <small>{tr("cuts")}</small>
          </section>
        </div>
        {(error || paused) && (
          <p role="status">
            {error && ui.error(error)}{" "}
            <button onClick={refresh}>{tr("retry")}</button>
          </p>
        )}
        {retryError && <p role="alert">{ui.error(retryError)}</p>}
        <h2 className={layout.detailsTitle}>{tr("details")}</h2>
        <p className={layout.description}>{tr("coreNote")}</p>
        <div className={layout.table} role="table" aria-label={tr("details")}>
          <div role="row" className={layout.columns}>
            {headings.map((k) => (
              <strong role="columnheader" key={k}>
                {tr(k)}
              </strong>
            ))}
          </div>
          {orderedKeys.map((key) => {
            const row = result.components.find((c) => c.component === key);
            const reason = result.reasons
              .find((r) => r.startsWith(key + "_"))
              ?.slice(key.length + 1);
            const waiting = ["QUEUED", "PROCESSING"].includes(
              row?.gradingStatus,
            );
            const href =
              row &&
              "/" +
                sections[key][0] +
                "/result?attemptId=" +
                row.attemptId +
                (purpose === "PRACTICE" ? "&practice=true" : "");
            const status = !row
              ? label("pending")
              : waiting
                ? tr("WAITING_AI")
                : reason
                  ? tr(reason)
                  : tr("COMPLETE");
            return (
              <div className={layout.row} role="row" key={key}>
                <strong role="cell" className={layout.skill}>
                  <SkillIcon component={key} />
                  {skill(key)}
                </strong>
                <strong role="cell" className={layout.score}>
                  {format(key === core ? result.core.score : row?.scaleScore)} /
                  50
                </strong>
                <span role="cell" className={layout.level}>
                  {row?.cefr ? (
                    <>
                      <span className={layout.mobileOnly}>CEFR </span>
                      {row.cefr}
                    </>
                  ) : key === core ? (
                    <>
                      <span className={layout.mobileOnly}>
                        {tr("coreSeparate")}
                      </span>
                      <span className={layout.desktopOnly}>—</span>
                    </>
                  ) : (
                    "—"
                  )}
                </span>
                <span role="cell" className={layout.time}>
                  {row?.startedAt && row.submittedAt
                    ? formatDuration(row.startedAt, row.submittedAt)
                    : "—"}
                  {row?.expiresAt &&
                    Date.parse(row.submittedAt) >= Date.parse(row.expiresAt) &&
                    " · " + tr("timeout")}
                </span>
                <span
                  role="cell"
                  className={layout.status}
                  data-ready={Boolean(row && !waiting && !reason)}
                >
                  {status}
                  {row?.adjustedByCore && (
                    <InfoTooltip
                      label={tr("adjusted")}
                      text={tr("adjusted") + " · " + tr("explain")}
                    />
                  )}
                </span>
                <div role="cell" className={layout.actions}>
                  {row && (
                    <>
                      <Link to={href}>{tr("view")}</Link>
                      <button
                        onClick={() =>
                          askAssistant(
                            t("chat.skillResultQuestion", {
                              skill: skill(key),
                            }),
                            { href },
                          )
                        }
                      >
                        {tr("chat")}
                      </button>
                      {reason === "AI_FAILED" && row.canRetry && (
                        <button
                          disabled={Boolean(retrying)}
                          onClick={() => retry(row)}
                        >
                          {tr("retry")}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <details className={layout.rule}>
          <summary>
            {tr("rule")}
            <ChevronDown size={18} />
          </summary>
          <p>{tr("explain")}</p>
          {result.reasons.includes("CORE_REFERENCE_INSUFFICIENT") && (
            <p>{tr("CORE_REFERENCE_INSUFFICIENT")}</p>
          )}
        </details>
        <div className={layout.footer}>
          <ResultBackButton
            to={listUrl(purpose)}
            targetLabel={tr("backToList")}
          />
          <button onClick={() => setRetake(true)}>{tr("redo")}</button>
        </div>
      </div>
      {retake && (
        <Confirmation
          purpose={purpose}
          selection={selection}
          close={() => setRetake(false)}
        />
      )}
    </div>
  );
}
