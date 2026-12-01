import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router-dom';
import { useCallback, useEffect, useState, useRef } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import Modal from "../../components/common/Modal";
import PageLoader from "../../components/common/PageLoader";
import { normalizeApiError } from "../../services/apiError";
import {
  attemptUrl,
  listUrl,
  post,
  sections,
  useLabels,
  useResource,
} from "./model";
import styles from "./FullTest.module.css";

function Countdown({ deadline, serverTime, reload }) {
  const [left, setLeft] = useState(null);
  useEffect(() => {
    const end =
      performance.now() + Date.parse(deadline) - Date.parse(serverTime);
    function tick() {
      const n = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      setLeft(n);
      if (!n) {
        clearInterval(timer);
        reload();
      }
    }
    const timer = setInterval(tick, 250);
    tick();
    return () => clearInterval(timer);
  }, [deadline, serverTime, reload]);
  return (
    <strong className={styles.clock}>
      {left === null
        ? "…"
        : Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0")}
    </strong>
  );
}
export default function SessionPage() {
  const location = useLocation();
  const { i18n } = useTranslation();
  const { id } = useParams(),
    { label, skill } = useLabels(),
    navigate = useNavigate(),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [ending, setEnding] = useState(false);
  const [params] = useSearchParams();
  const waiting = useRef(!params.has("overview"));
  const reload = useCallback(() => setRevision((n) => n + 1), []),
    {
      data,
      error: readError,
      loading,
    } = useResource("sessions/" + id, {}, revision);
  useEffect(() => {
    if (!data) return;
    if (data.progress.transition) waiting.current = true;
    else if (
      waiting.current &&
      data.purpose === "EXAM" &&
      data.status === "IN_PROGRESS"
    ) {
      const child = data.children.find((c) => c.status === "IN_PROGRESS");
      if (child) {
        waiting.current = false;
        navigate(attemptUrl(data, child.component, child.id), {
          replace: true,
        });
      }
    }
  }, [data, navigate]);
  useEffect(() => {
    window.addEventListener("pageshow", reload);
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener("pageshow", reload);
      window.removeEventListener("focus", reload);
    };
  }, [reload]);
  async function act(component) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!component) {
        await post("sessions/" + id + "/finish-early", {
          expectedRevision: data.revision,
        });
        setEnding(false);
        reload();
      } else {
        const { attemptId, session } = await post(
          "sessions/" + id + "/components/" + component + "/start",
          {
            expectedRevision: data.revision,
          },
        );
        if (
          session.status === "IN_PROGRESS" &&
          session.children.find((c) => c.id === attemptId)?.status ===
            "IN_PROGRESS"
        )
          navigate(attemptUrl(session, component, attemptId));
        else reload();
      }
    } catch (e) {
      setError(normalizeApiError(e).message);
      reload();
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <PageLoader />;
  if (readError || !data)
    return (
      <section className={styles.page}>
        <p role="alert">{readError}</p>
        <button onClick={reload}>{label("retry")}</button>
      </section>
    );
  if (data.status !== 'IN_PROGRESS') return <Navigate replace to={'/full-test/result/'+id}/>;
  const { progress, purpose, status } = data,
    next = progress.order[progress.currentIndex],
    open = status === "IN_PROGRESS",
    practice = purpose === "PRACTICE";
  return (
    <section className={styles.page}>
      <Link to={listUrl(purpose)}>{label("backList")}</Link>
      {location.state?.resumed && <p role="status">{label('resumedNotice')}</p>}
      <h1>{progress.set ? progress.title : label("overview")}</h1>
      <p>
        {label(purpose)} ·{" "}
        {label("completed", {
          count: data.children.filter((c) => c.status === "SUBMITTED").length,
        })}
      </p>
      {open && progress.transition && (
        <div className={styles.resume}>
          {label("transition")} · {skill(next)}{" "}
          <Countdown
            deadline={progress.transition.deadline}
            serverTime={data.serverTime}
            reload={reload}
          />
        </div>
      )}
      {open && practice && (
        <p>
          {label("expires")}{" "}
          {new Date(progress.practiceExpiresAt).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })}
        </p>
      )}
      <ol className={styles.parts}>
        {progress.order.map((s) => {
          const child = data.children.find((c) => c.component === s),
            pin = progress.components[s];
          return (
            <li key={s}>
              <div>
                <strong>
                  {skill(s)} · {pin.durationMinutes} {label("min")}
                </strong>
                <small>
                  {pin.title}
                  {practice &&
                    child?.score != null &&
                    child.maxScore != null &&
                    ` · ${child.score}/${child.maxScore}`}
                </small>
              </div>
              {child?.status === "SUBMITTED" ? (
                practice || status !== "IN_PROGRESS" ? (
                  <Link
                    to={
                      "/" +
                      sections[s][0] +
                      "/result?attemptId=" +
                      child.id +
                      (practice ? "&practice=true" : "")
                    }
                  >
                    {label("result")}
                  </Link>
                ) : (
                  label("submitted")
                )
              ) : open && (practice || next === s) ? (
                <button disabled={busy} onClick={() => act(s)}>
                  {label(child ? "resume" : "start")}
                </button>
              ) : (
                label("pending")
              )}
            </li>
          );
        })}
      </ol>
      {error && <p role="alert">{error}</p>}
      {open && <button onClick={() => setEnding(true)}>{label("end")}</button>}
      {ending && (
        <Modal title={label("end")} onClose={() => setEnding(false)}>
          <p>{label("endConfirm")}</p>
          <button disabled={busy} onClick={() => act(null)}>
            {label("end")}
          </button>
        </Modal>
      )}
    </section>
  );
}
