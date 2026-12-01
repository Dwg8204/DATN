import SkillIcon from '../../components/common/SkillIcon';
import { Lock, Unlock } from 'lucide-react';
import {SKILLS} from '../../constants/skills';
import { useEffect, useState } from "react";
import TestPickerDialog from "../../components/common/TestPickerDialog";
import PageLoader from "../../components/common/PageLoader";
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

function Picker({ component, purpose, choose, close, selected }) {
  const { label, skill } = useLabels(),
    [search, setSearch] = useState(""),
    [state, setState] = useState(""),
    [page, setPage] = useState(1),
    pageSize = 5;
  const { data, error, loading } = useResource("candidates", {
    purpose,
    component,
    search,
    page,
    pageSize,
    ...(state ? { state } : {}),
  });
  return (
    <TestPickerDialog title={label("choose")+" · "+skill(component)} onClose={close} search={search} searchLabel={label("search")} onSearch={v=>{setSearch(v);setPage(1)}}
      selected={data?.items.find(c=>c.testId===selected)?.snapshotId} items={(data?.items??[]).map(c=>({...c,statusLabel:label(c.state)}))} onChoose={choose}
      filter={<select aria-label={label("status")} value={state} onChange={e=>{setState(e.target.value);setPage(1)}}>{["","done","notDone"].map(v=><option key={v} value={v}>{label(v||"all")}</option>)}</select>}
      footer={data?.total>pageSize && <><button aria-label={label("backList")} disabled={page===1} onClick={()=>setPage(page-1)}>‹</button>{page}<button aria-label={label("continue")} disabled={page*pageSize>=data.total} onClick={()=>setPage(page+1)}>›</button></>}>
      {loading&&<PageLoader/>}{error&&<p role="alert">{error}</p>}{data&&!data.total&&<p>{label("none")}</p>}
    </TestPickerDialog>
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
      <div className={styles.actions} role="tablist" aria-label={label("custom")}>
        {[false, true].map((m) => (
          <button
            key={String(m)}
            role="tab" aria-selected={m === manual}
            onClick={() => change(m)}
          >
            {label(m ? "manual" : "random")}
          </button>
        ))}
      </div>
      </header><div className={styles.tools}>
        <span>{label("selected", { count: picked.length })} · {picked.reduce((sum,key)=>sum+parts[key].durationMinutes,0)} {label("min")}</span>
        {!manual && (
          <button className={styles.primary} disabled={busy} onClick={() => roll()}>
            {label(picked.length ? "reroll" : "generate")}
          </button>
        )}
      </div>
      {(manual || rolled || picked.length>0) && <ol className={styles.parts}>
        {order.map((s) => (
          <li key={s}>
            <div>
              <strong><SkillIcon component={s}/> {skill(s)} · {SKILLS[s].minutes} {label("min")}</strong>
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
                <button aria-pressed={!!locks[s]} disabled={!parts[s]||busy} onClick={()=>setLocks({...locks,[s]:!locks[s]})}>{locks[s]?<Lock size={16}/>:<Unlock size={16}/>} {label("keep")}</button>
                <button disabled={busy || locks[s]} onClick={() => roll(s)}>
                  {label("rerollOne")}
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>}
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
          selected={parts[picker]?.testId} component={picker}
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
