import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ui from "./StudyReview.module.css";
import { personalizationApi } from "../services/personalizationApi";
import styles from "./Personalization.module.css";
import FinalGoalSuggestion from "./FinalGoalSuggestion";
import ReportEvidence from "./ReportEvidence";

export default function WeeklyReportPage() {
  const { id } = useParams();
  return <ReportDetail key={id} id={id} />;
}

function ReportDetail({ id }) {
  const [, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const [report, setReport] = useState(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    let timer;
    const load = async () => {
      try {
        const data = await personalizationApi.report(id);
        if (!active) return;
        setReport(data);
        setError(false);
        if (["PENDING", "FAILED"].includes(data.status))
          timer = setTimeout(load, 15_000);
      } catch {
        if (active) setError(true);
      }
    };
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, reload]);
  const snapshot = report?.snapshot;
  const content = report?.content;
  const final = report?.kind === "FINAL";
  return (
    <div className={ui.page}>
      <div className={ui.wrap}>
        <Link
          className={ui.back}
          to={
            report?.goalId
              ? `/profile/reports?goalId=${report.goalId}`
              : "/profile/reports"
          }
        >
          ← {t("personalization.reportsTitle")}
        </Link>
        <div className={ui.titleRow}>
          <h1>
            {t(
              final
                ? "personalization.finalReport"
                : report?.kind === "MIDTERM"
                  ? "personalization.midtermReport"
                  : "personalization.weeklyReport",
              { week: report?.weekIndex ?? "" },
            )}
          </h1>
          <div className={ui.buttons}>
            <button onClick={() => setReload((value) => value + 1)}>
              {t("personalization.reload")}
            </button>
            {report && (
              <button
                className={ui.primary}
                onClick={() =>
                  setSearchParams(
                    (previous) => {
                      const next = new URLSearchParams(previous);
                      next.set("chat", "1");
                      next.set("chatRequest", crypto.randomUUID());
                      return next;
                    },
                    { replace: true },
                  )
                }
              >
                {t("personalization.askReport")}
              </button>
            )}
          </div>
        </div>
        {error && <p role="alert">{t("personalization.reportUnavailable")}</p>}
        {!report && !error && (
          <p role="status">{t("personalization.reportLoading")}</p>
        )}
        {report && (
          <>
            <p className={ui.subtitle}>
              {report.coversFrom} – {report.coversTo} · {t("goal.targetBand")}{" "}
              {snapshot.band.target ?? "—"}
            </p>
            {report.source !== "AI" && (
              <p className={ui.muted} role="status">
                {t("personalization.reportFallback")}
              </p>
            )}
            <section className={ui.panel}>
              <h2>{t("personalization.periodResults")}</h2>
              <dl className={ui.metrics}>
                <div>
                  <dt>
                    {t(
                      final
                        ? "personalization.finalTests"
                        : "personalization.reportTests",
                    )}
                  </dt>
                  <dd>{snapshot.period.completed}</dd>
                </div>
                <div>
                  <dt>{t("personalization.reportActiveDays")}</dt>
                  <dd>{snapshot.period.activeDays}</dd>
                </div>
                <div>
                  <dt>{t("personalization.reportVocab")}</dt>
                  <dd>{snapshot.period.vocabReviewed}</dd>
                </div>
                <div>
                  <dt>
                    {t(
                      final
                        ? "personalization.finalPlanDone"
                        : "personalization.reportPlanDone",
                    )}
                  </dt>
                  <dd>{Math.round(snapshot.period.planDoneRatio * 100)}%</dd>
                </div>
                <div>
                  <dt>{t("personalization.reportGoalProgress")}</dt>
                  <dd>
                    {snapshot.goal?.completed ?? 0}/
                    {snapshot.goal?.targetTests ?? 0}
                  </dd>
                </div>
                <div>
                  <dt>{t("personalization.reportExpected")}</dt>
                  <dd>{snapshot.goal?.expected ?? 0}</dd>
                </div>
              </dl>
            </section>
            <div className={ui.columns}>
              <section className={ui.panel}>
                <h2>{t("personalization.reportGoalHeading")}</h2>
                {final && report.outcome && (
                  <section>
                    <p>
                      {t("personalization.finalLifecycle")}:{" "}
                      {t(
                        `personalization.lifecycle.${report.outcome.lifecycle}`,
                      )}
                    </p>
                    <p>
                      {t(
                        report.outcome.testTargetReached
                          ? "personalization.finalTestsReached"
                          : "personalization.finalTestsNotReached",
                      )}
                    </p>
                    {report.outcome.targetReachedOn && (
                      <p>
                        {t("personalization.reachedOn", {
                          date: report.outcome.targetReachedOn,
                        })}
                      </p>
                    )}
                    <p>
                      {t(
                        `personalization.bandOutcome.${report.outcome.bandTargetStatus}`,
                      )}
                    </p>
                  </section>
                )}
                {snapshot.goal && (
                  <p>{t(`personalization.pace.${snapshot.goal.status}`)}</p>
                )}
                <p>
                  <strong className={ui.band}>
                    {snapshot.band.overallEstimate ?? "—"}
                  </strong>{" "}
                  {t("personalization.reportEstimatedBand")} ·{" "}
                  {t("goal.targetBand")}: {snapshot.band.target ?? "—"}
                </p>
                {(final || report.kind === "MIDTERM") &&
                  snapshot.bandChange?.length > 0 && (
                    <section
                      aria-label={t("personalization.ability.changeTitle")}
                    >
                      <h2>{t("personalization.ability.changeTitle")}</h2>
                      <div className={styles.bandTableWrap}>
                        <table className={styles.bandTable}>
                          <thead>
                            <tr>
                              <th scope="col">
                                {t("personalization.ability.skill")}
                              </th>
                              <th scope="col">
                                {t("personalization.ability.baseline")}
                              </th>
                              <th scope="col">
                                {t("personalization.ability.current")}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {snapshot.bandChange.map((row) => (
                              <tr key={row.skill}>
                                <th scope="row">
                                  {t(
                                    "personalization.ability.skills." +
                                      row.skill,
                                  )}
                                </th>
                                <td>{row.baseline ?? "—"}</td>
                                <td>{row.current ?? "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {!snapshot.baseline && (
                        <p className={ui.muted}>
                          {t("personalization.ability.noBaseline")}
                        </p>
                      )}
                    </section>
                  )}
                {snapshot.errorPatterns?.length > 0 && (
                  <section data-testid="error-patterns">
                    <h2>{t("personalization.grounding.patterns")}</h2>
                    <p className={ui.muted}>
                      {t("personalization.grounding.coverage")}
                    </p>
                    <ul>
                      {snapshot.errorPatterns.map((p) => (
                        <li key={p.patternId}>
                          {p.lessonTitle} ·{" "}
                          {t("personalization.grounding.count", {
                            count: p.count,
                          })}
                          {p.priorCount > 0 && (
                            <>
                              {" "}
                              ·{" "}
                              {t("personalization.grounding.prior", {
                                count: p.priorCount,
                              })}
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </section>
              {content && (
                <article className={ui.panel}>
                  <h2>{t("personalization.reportNotes")}</h2>
                  <h3>{content.headline}</h3>
                  <p>{content.narrative}</p>
                  {content.progressSoFar && (
                    <>
                      <h3>{t("personalization.reportSoFar")}</h3>
                      <p>{content.progressSoFar}</p>
                    </>
                  )}
                  {content.wins?.length > 0 && (
                    <>
                      <h3>{t("personalization.reportWins")}</h3>
                      <ul>
                        {content.wins.map((text, i) => (
                          <li key={i}>{text}</li>
                        ))}
                      </ul>
                    </>
                  )}
                  {content.nextSteps?.length > 0 && (
                    <>
                      <h3>{t("personalization.reportNextSteps")}</h3>
                      <ul>
                        {content.nextSteps.map((text, i) => (
                          <li key={i}>
                            {text}
                            {content.citations && (
                              <ReportEvidence
                                index={i}
                                citations={content.citations}
                                sources={report.sources}
                                candidates={report.candidates}
                              />
                            )}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {content.achievements?.length > 0 && (
                    <>
                      <h3>{t("personalization.reportWins")}</h3>
                      <ul>
                        {content.achievements.map((text, i) => (
                          <li key={i}>{text}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </article>
              )}
            </div>
            {final && content?.nextGoalSuggestion && (
              <FinalGoalSuggestion
                key={report.id}
                suggestion={content.nextGoalSuggestion}
              />
            )}
            <p className={ui.end}>
              <Link to="/profile/dashboard">
                {t("personalization.reportOpenPlan")}
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
