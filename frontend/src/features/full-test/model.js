import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import api from "../../services/api";
import { normalizeApiError } from "../../services/apiError";

export const sections = {
  GRAMMAR_VOCAB: ["grammar-vocab"],
  READING: ["reading"],
  LISTENING: ["listening"],
  WRITING: ["writing"],
  SPEAKING: ["speaking"],
};
export const totalMinutes = parts => parts?.length && parts.every(part => part.durationMinutes > 0)
  ? parts.reduce((total, part) => total + part.durationMinutes, 0) : '…';
export const order = Object.keys(sections);
export const listUrl = (p) =>
  "/full-test/" + (p === "EXAM" ? "tests" : "practice");
export const sessionUrl = (id) => "/full-test/session/" + id;
export function attemptUrl(session, skill, id) {
  const pin = session.progress.components[skill];
  const q = new URLSearchParams({
    attemptId: id,
    testId: pin.testId,
    isFull: "true",
    fullTest: session.sessionId,
    sequence: session.progress.order.join(","),
    completed: session.children.filter(c => c.status === "SUBMITTED").map(c => c.component).join(","),
    section: String(session.progress.order.indexOf(skill) + 1),
  });
  if (
    session.children.filter((child) => child.status === "SUBMITTED").length ===
    4
  )
    q.set("finalSection", "true");
  if (session.purpose === "PRACTICE") q.set("practice", "true");
  const saved = session.children.find((c) => c.id === id)?.currentQuestionKey;
  const part = /^p([1-4]):/.exec(saved)?.[1] ?? 1;
  return "/" + sections[skill][0] + "/test/part" + part + "?" + q;
}
export function useLabels() {
  const { t } = useTranslation();
  return {
    label: (key, values) => t("fullTest." + key, values),
    skill: (key) => t("fullTestAdmin." + key),
  };
}
export function useResource(path, params = {}, revision = 0) {
  const key = path ? path + "?" + new URLSearchParams(params) : null;
  const [state, set] = useState({});
  useEffect(() => {
    if (!key) return;
    const abort = new AbortController();
    api
      .get("/full-tests/" + key, { signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted) set({ key, data, revision });
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          set({ key, error: normalizeApiError(e).message, revision });
      });
    return () => abort.abort();
  }, [key, revision]);
  return state.key === key && revision === state.revision
    ? state
    : { loading: Boolean(key) };
}
export const post = async (path, body) =>
  (await api.post("/full-tests/" + path, body)).data;
export function readDraft(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
export function writeDraft(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage can be disabled. */
  }
}
