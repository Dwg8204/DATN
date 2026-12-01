import { useEffect, useState } from "react";
import Modal from "../../components/common/Modal";
import PageLoader from "../../components/common/PageLoader";
import Pagination from "../../components/common/Pagination";
import { useAuth } from "../../context/AuthContext";
import { normalizeApiError } from "../../services/apiError";
import {
  order,
  post,
  readDraft,
  useLabels,
  useResource,
  writeDraft,
} from "./model";
import styles from "./FullTest.module.css";

function Picker({ component, purpose, choose, close }) {
  const { label, skill } = useLabels(),
    [search, setSearch] = useState(""),
    [state, setState] = useState(""),
    [page, setPage] = useState(1),
    [pageSize, setSize] = useState(5);
  const { data, error, loading } = useResource("candidates", {
    purpose,
    component,
    search,
    page,
    pageSize,
    ...(state ? { state } : {}),
  });
  return (
    <Modal title={label("choose") + " · " + skill(component)} onClose={close}>
      <div className={styles.dialog}>
        <input
          aria-label={label("search")}
          placeholder={label("search")}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label={label("status")}
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            setPage(1);
          }}
        >
          {["", "done", "notDone"].map((s) => (
            <option key={s} value={s}>
              {label(s || "all")}
            </option>
          ))}
        </select>
        {loading && <PageLoader />}
        {error && <p role="alert">{error}</p>}
        {data?.items.map((c) => (
          <button key={c.testId} onClick={() => choose(c)}>
            {c.title} · {label(c.state)}
          </button>
        ))}
        {data && !data.total && <p>{label("none")}</p>}
        {!!data?.total && (
          <Pagination
            {...{
              page,
              pageSize,
              totalItems: data.total,
              onPageChange: setPage,
              onPageSizeChange: (n) => {
                setSize(n);
                setPage(1);
              },
            }}
          />
        )}
      </div>
    </Modal>
  );
}
export default function Builder({ purpose, manual, change, confirm }) {
  const { label, skill } = useLabels(),
    { user } = useAuth(),
    key = ["full-test", user.id, purpose, manual ? "manual" : "random"].join(
      "/",
    );
  const [rolled, setRolled] = useState(false);
  const [parts, setParts] = useState(() => readDraft(key)),
    [locks, setLocks] = useState({}),
    [picker, setPicker] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""), [missing, setMissing] = useState([]);
  useEffect(() => writeDraft(key, parts), [key, parts]);
  async function roll(only) {
    setBusy(true);
    setError("");
    setMissing([]);
    try {
      const keep = Object.fromEntries(
        order
          .filter((s) => parts[s] && (only ? s !== only : locks[s]))
          .map((s) => [s, parts[s].testId]),
      );
      const { items } = await post("random-preview", { purpose, keep });
      setRolled(true);
      setParts(Object.fromEntries(items.map((c) => [c.component, c])));
    } catch (e) {
      setMissing(e.response?.data?.error?.details?.components ?? []);
      setError(normalizeApiError(e).message);
    } finally {
      setBusy(false);
    }
  }
  const picked = order.filter((s) => parts[s]);
  return (
    <>
      <section className={styles.builder}><header className={styles.builderHead}><h2>{label("custom")}</h2>
      <div className={styles.actions}>
        {[false, true].map((m) => (
          <button
            key={String(m)}
            aria-pressed={m === manual}
            onClick={() => change(m)}
          >
            {label(m ? "manual" : "random")}
          </button>
        ))}
      </div>
      </header><div className={styles.tools}>
        <span>{label("selected", { count: picked.length })}</span>
        {!manual && (
          <button className={styles.primary} disabled={busy} onClick={() => roll()}>
            {label(picked.length ? "reroll" : "generate")}
          </button>
        )}
      </div>
      <ol className={styles.parts}>
        {order.map((s) => (
          <li key={s}>
            <div>
              <strong>{skill(s)}</strong>
              <small>
                {parts[s]?.title ||
                  (missing.includes(s) ? label("none") : label(rolled && !manual ? "none" : "unselected"))}
                {parts[s] && " · " + label(parts[s].state)}
              </small>
            </div>
            {manual ? (
              <button onClick={() => setPicker(s)}>
                {label(parts[s] ? "change" : "choose")}
              </button>
            ) : (
              <div className={styles.actions}>
                <label>
                  <input
                    type="checkbox"
                    checked={!!locks[s]}
                    disabled={!parts[s] || busy}
                    onChange={(e) =>
                      setLocks({ ...locks, [s]: e.target.checked })
                    }
                  />
                  {label("keep")}
                </label>
                <button disabled={busy || locks[s]} onClick={() => roll(s)}>
                  {label("rerollOne")}
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {error && <p role="alert">{error}</p>}
      <button
        className={styles.primary}
        disabled={picked.length !== 5 || busy}
        onClick={() =>
          confirm({
            source: manual ? "MANUAL" : "RANDOM",
            components: order.map((s) => parts[s]),
          })
        }
      >
        {label("continue")}
      </button>
      </section>
      {picker && (
        <Picker
          component={picker}
          purpose={purpose}
          close={() => setPicker("")}
          choose={(c) => {
            setParts({ ...parts, [picker]: c });
            setPicker("");
          }}
        />
      )}
    </>
  );
}
