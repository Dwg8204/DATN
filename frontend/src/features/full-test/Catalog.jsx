import CommentSection from '../../components/shared/CommentSection/CommentSection';
import RoleGuard from "../auth/components/RoleGuard";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Plus, ArrowRight } from "lucide-react";
import TestCatalogList from "../../pages/TestCatalogList";
import listStyles from "../../pages/TestListPage.module.css";

import { useAuth } from "../../context/AuthContext";
import {
  listUrl,
  order,
  totalMinutes,
  sessionUrl,
  useLabels,
  useResource,
} from "./model";
import Builder from "./Builder";
import Confirmation from "./Confirmation";
import styles from "./FullTest.module.css";

function Resume({ purpose }) {
  const { label, skill } = useLabels(),
    { data } = useResource("sessions/active", { purpose });
  return data?.status === "IN_PROGRESS" ? (
    <Link className={styles.resume} to={sessionUrl(data.sessionId)}>
      {label("resume")} · {label(purpose)} ·{" "}
      {label("completed", {
        count: data.children.filter((c) => c.status === "SUBMITTED").length,
      })}
      {purpose === "EXAM" &&
        data.progress.order[data.progress.currentIndex] &&
        " · " + skill(data.progress.order[data.progress.currentIndex])}{" "}
      <ArrowRight size={16} />
    </Link>
  ) : null;
}
export function Overview() {
  const {data: settings} = useResource("settings");
  const minutes = settings?.durationMinutes;
  const { label, skill } = useLabels(),
    { user } = useAuth();
  return (
    <section className={styles.page}>
      <h1>{label("overview")}</h1>
      <p>{label("intro", {minutes: minutes ? Object.values(minutes).reduce((a,b)=>a+b,0) : "…"})}</p>
      {user && (
        <>
          <Resume purpose="EXAM" />
          <Resume purpose="PRACTICE" />
        </>
      )}
      <ol className={styles.timeline}>
        {order.map((s) => (
          <li key={s}>
            <strong>{skill(s)}</strong>
            <span>
              {minutes?.[s] ?? "…"} {label("min")}
            </span>
          </li>
        ))}
      </ol>
      <p>{label("scoring")}</p>
      <div className={styles.actions}>
        {["EXAM", "PRACTICE"].map((p) => (
          <Link className={styles.primary} key={p} to={listUrl(p)}>
            {label(p)}
          </Link>
        ))}
      </div>
      <p>
        <a
          target="_blank"
          rel="noreferrer"
          href="https://www.britishcouncil.org/exam/aptis/practice-materials"
        >
          {label("source")}
        </a>
      </p>
      <CommentSection skill="full-test"/>
    </section>
  );
}
export default function Catalog({ purpose }) {
  const { label } = useLabels(),
    [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const allowedRoles = purpose === "EXAM" ? ["STUDENT"] : ["STUDENT", "ADMIN"];
  const custom = params.get("source") === "custom",
    manual = params.get("custom") === "manual",
    preset = params.get("set");
  const [selection, setSelection] = useState(null),
    [search, setSearch] = useState(""),
    [state, setState] = useState(""),
    [page, setPage] = useState(1),
    [pageSize, setSize] = useState(10);
  const list = useResource(custom ? null : "sets", {
    purpose,
    search,
    page,
    pageSize,
    ...(state ? { state } : {}),
  });
  const navigate = useNavigate();
  const detail = useResource(preset ? "sets/" + preset : null, { purpose });
  return (
    <section className={custom ? styles.page : undefined}>
      {custom && <><Link to="/full-test/overview">{label("overview")}</Link>
      <h1>{label(purpose)}</h1>
      {user && <Resume purpose={purpose} />}</>}
      {custom ? (
        <>
          <button
            onClick={() => {
              setSelection(null);
              setParams({});
            }}
          >
            {label("backList")}
          </button>
          <RoleGuard allowedRoles={allowedRoles}>
            <Builder
              key={manual ? "manual" : "random"}
              purpose={purpose}
              manual={manual}
              change={(m) =>
                setParams({ source: "custom", custom: m ? "manual" : "random" })
              }
              confirm={setSelection}
            />
          </RoleGuard>
        </>
      ) : (
        <TestCatalogList title={label(purpose)} purpose={purpose} query={search}
          setQuery={value => {setSearch(value); setPage(1);}}
          beforeList={user && <Resume purpose={purpose}/>} filter={<select
              aria-label={label("status")}
              value={state}
              onChange={(e) => {
                setState(e.target.value);
                setPage(1);
              }}
            >
              {["", "notDone", "active", "done"].map((k) => (
                <option key={k} value={k}>
                  {label(k || "all")}
                </option>
              ))}
            </select>}
          firstCard={<button className={`${listStyles.testCard} ${styles.randomCard}`} onClick={() => setParams({source:"custom", custom:"random"})}>
            <Plus aria-hidden="true"/><strong>{label("createRandom")}</strong><small>{label("customHelp")}</small>
          </button>}
          tests={(list.data?.items ?? []).map(row => ({...row, part:label("overview"), pictureUrl:row.cover?.pictureUrl,
            desc:[label("meta",{minutes: totalMinutes(row.components)}),label("attempts",{count:row.attempts}),row.cefr].filter(Boolean).join(" · "),
            status:{active:"In Progress",done:"Completed",notDone:"Not Started"}[row.state],
            hideStats:true,canReview:Boolean(row.lastResult),actionLabel:label(row.state === "active" ? "resume" : "view")}))}
          startTest={row => row.state === "active" ? navigate(sessionUrl(row.sessionId)) : setParams({set:row.id})}
          handleReviewTest={row => navigate(sessionUrl(row.lastResult))}
          isAuthenticated={Boolean(user)} loading={list.loading} error={list.error}
          page={page} pageSize={pageSize} totalItems={list.data?.total ?? 0}
          setPage={setPage} setPageSize={size => {setSize(size); setPage(1);}}
          afterList={list.data?.total === 0 && <p>{label("empty")}</p>} />
      )}
      {detail.error && <p role="alert">{detail.error}</p>}
      {(selection || detail.data) && (
        <RoleGuard allowedRoles={allowedRoles}>
          <Confirmation
            purpose={purpose}
            selection={
              selection || {
                source: "PRESET",
                setTestId: preset,
                components: detail.data.order.map((s) =>
                  detail.data.components.find((c) => c.component === s),
                ),
              }
            }
            close={() => {
              setSelection(null);
              if (preset) setParams({});
            }}
          />
        </RoleGuard>
      )}
    </section>
  );
}
