import SkillIcon from '../../components/common/SkillIcon';
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Modal from "../../components/common/Modal";
import PageLoader from "../../components/common/PageLoader";
import { normalizeApiError } from "../../services/apiError";
import { totalMinutes, attemptUrl, post, sessionUrl, useLabels, useResource } from "./model";
import styles from "./FullTest.module.css";

export default function Confirmation({ purpose, selection, close }) {
  const { label, skill } = useLabels(),
    { i18n } = useTranslation(),
    navigate = useNavigate();
  const requestId = useRef(crypto.randomUUID()),
    audio = useRef(null),
    stream = useRef(null),
    alive = useRef(true);
  const [soundPlayed, setSoundPlayed] = useState(false),
    [heard, setHeard] = useState(false),
    [level, setLevel] = useState(0),
    [mic, setMic] = useState(false),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [checking, setChecking] = useState(false),
    [error, setError] = useState(""),
    [invalid, setInvalid] = useState([]);
  const config = useResource("settings");
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stream.current?.getTracks().forEach((t) => t.stop());
      audio.current?.close().catch(() => {});
    };
  }, []);
  async function listen() {
    try {
      const ctx = audio.current ?? new AudioContext();
      audio.current = ctx;
      await ctx.resume();
      const oscillator = ctx.createOscillator(),
        gain = ctx.createGain();
      gain.gain.value = 0.08;
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.4);
      setSoundPlayed(true);
    } catch {
      setError(label("audioError"));
    }
  }
  async function checkMic() {
    setChecking(true);
    setError("");
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = input;
      if (!alive.current) return;
      const ctx = audio.current ?? new AudioContext();
      audio.current = ctx;
      await ctx.resume();
      const source = ctx.createMediaStreamSource(input);
      const analyser = ctx.createAnalyser();
      source.connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      try {
        for (let i = 0; i < 12 && alive.current; i++) {
          analyser.getByteTimeDomainData(samples);
          setLevel(
            samples.reduce((peak, n) => Math.max(peak, Math.abs(n - 128)), 0),
          );
          await new Promise((resolve) => setTimeout(resolve, 80));
        }
      } finally {
        source.disconnect();
        analyser.disconnect();
      }
      if (alive.current) setMic(true);
    } catch {
      if (alive.current) setError(label("micError"));
    } finally {
      stream.current?.getTracks().forEach((track) => track.stop());
      if (alive.current) setChecking(false);
    }
  }
  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await post("sessions", {
        sessionId: requestId.current,
        purpose,
        source: selection.source,
        feedbackLocale: i18n.language.startsWith("vi") ? "vi" : "en",
        ...(selection.setTestId
          ? { setTestId: selection.setTestId }
          : {
              testIds: Object.fromEntries(
                selection.components.map((p) => [p.component, p.testId]),
              ),
            }),
      });
      if (data.resumed) {
        navigate(sessionUrl(data.sessionId), {state: {resumed: true}});
        return;
      }
      if (
        data.purpose === "EXAM" &&
        data.revision === 0 &&
        data.status === "IN_PROGRESS"
      ) {
        const first = data.progress.order[0];
        const opened = await post(
          "sessions/" + data.sessionId + "/components/" + first + "/start",
          {
            expectedRevision: data.revision,
          },
        );
        navigate(attemptUrl(opened.session, first, opened.attemptId));
      } else navigate(sessionUrl(data.sessionId));
    } catch (e) {
      setInvalid(e.response?.data?.error?.details?.components ?? []);
      setError(normalizeApiError(e).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      footer={<><button onClick={close} disabled={busy}>{label("cancel")}</button>        <button
          className={styles.primary}
          disabled={
            busy ||
            !config.data ||
            !heard ||
            (purpose === "EXAM" && !mic) ||
            (config.data.speaking && !consent) ||
            invalid.length > 0
          }
          onClick={start}
        >
          {label("start")}
        </button></>}
      title={label("confirm")}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <div className={styles.dialog}>
        <p>
          {label(selection.source)} · {label("meta",{minutes:totalMinutes(selection.components)})}
        </p>
        <div className={styles.chips}>
          {selection.components.map((c) => (
            <details key={c.component} data-invalid={invalid.includes(c.component)}>
              <summary><SkillIcon component={c.component}/><strong>
                  {skill(c.component)} · {c.durationMinutes} {label("min")}
                </strong></summary>
                <small>{c.title}</small>
                {invalid.includes(c.component) && (
                  <span role="alert">{label("stale")}</span>
                )}
            </details>
          ))}
        </div>
        <p>{label(purpose === "EXAM" ? "examRules" : "practiceRules")}</p>
        <div className={styles.actions}>
          <button onClick={listen}>{label("speaker")}</button>
          {soundPlayed && (
            <label>
              <input
                type="checkbox"
                checked={heard}
                onChange={(e) => setHeard(e.target.checked)}
              />
              {label("heard")}
            </label>
          )}
          <button disabled={checking} onClick={checkMic}>
            {label(mic ? "micOk" : "mic")}
          </button>
        </div>
        {(checking || mic) && (
          <meter aria-label={label("mic")} min="0" max="128" value={level} />
        )}
        {(!heard || (purpose==="EXAM" && !mic) || (config.data?.speaking && !consent)) && <small>{[!heard&&label("heard"),purpose==="EXAM"&&!mic&&label("mic"),config.data?.speaking&&!consent&&label("consent")].filter(Boolean).join(" · ")}</small>}
        {config.data && (!config.data.speaking || !config.data.writing) && (
          <p>{label("aiOff")}</p>
        )}
        {config.data?.speaking && (
          <label>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            {label("consent")}
          </label>
        )}
        {(error || config.error) && <p role="alert">{error || config.error}</p>}
        {busy && <PageLoader />}

      </div>
    </Modal>
  );
}
