import SkillIcon from '../../components/common/SkillIcon';
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Headphones, Mic } from 'lucide-react';
import TestHeader from '../../components/layout/TestHeader';
import { IntroductionActions } from '../../pages/IntroductionPage';
import styles from './Confirmation.module.css';
import PageLoader from "../../components/common/PageLoader";
import { normalizeApiError } from "../../services/apiError";
import { totalMinutes, attemptUrl, post, sessionUrl, useLabels, useResource } from "./model";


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
  const dialog = useRef(null);
  const heading = useRef(null);
  const [devices, setDevices] = useState(false);
  const [playing, setPlaying] = useState(false);
  const config = useResource("settings");
  useEffect(() => {
    alive.current = true;
    const previous = document.activeElement;
    const element = dialog.current;
    element.showModal();
    return () => {
      alive.current = false;
      element.close();
      previous?.focus();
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
      setPlaying(true);
      oscillator.onended = () => { if (alive.current) setPlaying(false); };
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
      if (!alive.current) {
        input.getTracks().forEach(track => track.stop());
        return;
      }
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
  useEffect(() => {
    if (devices) {
      dialog.current.scrollTop = 0;
      heading.current?.focus();
    }
  }, [devices]);

  const ready = config.data && heard && (purpose !== 'EXAM' || mic)
    && (!config.data.speaking || consent) && invalid.length === 0;

  return (
    <dialog ref={dialog} aria-label={label(devices ? 'devices' : 'confirm')} className={styles.screen}
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <TestHeader testTakerId="" showTimer={false} onExit={busy ? () => {} : close} />
      <main className={styles.main}>
        {!devices ? <div className={styles.overview}>
          <section className={styles.card}>
            <h1>{label('sectionOrder')}</h1>
            <ol className={styles.order}>{selection.components.map((part, index) =>
              <li key={part.component}>
                <span className={styles.number}>{String(index + 1).padStart(2, '0')}</span>
                <SkillIcon component={part.component} size={24} />
                <details><summary>{skill(part.component)}</summary><small>{part.title}</small></details>
                <strong>{part.durationMinutes} {label('min')}</strong>
              </li>)}</ol>
          </section>
          <aside className={styles.summary}>
            <p>{label(selection.source)}</p>
            <strong className={styles.duration}>{totalMinutes(selection.components)} {label('min')}</strong>
            <h2>{label('rules')}</h2><p>{label(purpose === 'EXAM' ? 'examRules' : 'practiceRules')}</p>
          </aside>
        </div> : <>
          <h1 ref={heading} tabIndex={-1}>{label('devices')}</h1>
          <div className={styles.devices}>
            <section className={styles.card}><Headphones aria-hidden="true" /><h2>{label('outputDevice')}</h2>
              <div className={styles.wave} data-playing={playing} aria-hidden="true">
                {Array.from({length: 30}, (_, i) => <i key={i} style={{'--height': (10 + 75 * Math.abs(Math.sin(i * 1.2))) + '%', animationDelay: (-0.08 * i) + 's'}} />)}
              </div>
              <button onClick={listen} disabled={playing || busy}>{label('speaker')}</button>
              {soundPlayed && <label><input type="checkbox" checked={heard} onChange={e => setHeard(e.target.checked)} />{label('heard')}</label>}
            </section>
            <section className={styles.card}><Mic aria-hidden="true" /><h2>{label('inputDevice')}</h2>
              <meter className={styles.meter} aria-label={label('mic')} min="0" max="128" value={checking ? level : 0} />
              <button onClick={checkMic} disabled={checking || busy}>{label(mic ? 'micOk' : 'mic')}</button>
            </section>
          </div>
          {config.data?.speaking && <label className={styles.consent}><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />{label('consent')}</label>}
          {config.data && (!config.data.speaking || !config.data.writing) && <p>{label('aiOff')}</p>}
        </>}
        {invalid.length > 0 && <p role="alert">{invalid.map(skill).join(', ')} · {label('stale')}</p>}
        {(error || config.error) && <p role="alert">{error || config.error}</p>}
        {busy && <PageLoader />}
        <IntroductionActions onAction={devices ? start : () => setDevices(true)} disabled={busy || (devices && !ready)}>
          {label(devices ? 'start' : 'continue')}
        </IntroductionActions>
      </main>
    </dialog>
  );
}
