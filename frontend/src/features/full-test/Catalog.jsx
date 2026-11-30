import RoleGuard from "../auth/components/RoleGuard";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, ArrowRight } from "lucide-react";
import Pagination from "../../components/common/Pagination";
import PageLoader from "../../components/common/PageLoader";
import { useAuth } from "../../context/AuthContext";
import {
  listUrl,
  order,
  sections,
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
  const { label, skill } = useLabels(),
    { user } = useAuth();
  return (
    <section className={styles.page}>
      <h1>{label("overview")}</h1>
      <p>{label("intro")}</p>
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
              {sections[s][1]} {label("min")}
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
  const detail = useResource(preset ? "sets/" + preset : null, { purpose });
  return (
    <section className={styles.page}>
      <Link to="/full-test/overview">{label("overview")}</Link>
      <h1>{label(purpose)}</h1>
      {user && <Resume purpose={purpose} />}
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
        <>
          <div className={styles.tools}>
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
              {["", "notDone", "active", "done"].map((k) => (
                <option key={k} value={k}>
                  {label(k || "all")}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.list}>
            <button
              className={styles.create}
              onClick={() => setParams({ source: "custom", custom: "random" })}
            >
              <Plus />
              <span>
                <strong>{label("custom")}</strong>
                <small>{label("customHelp")}</small>
              </span>
              <ArrowRight />
            </button>
            {list.loading && <PageLoader />}
            {list.error && <p role="alert">{list.error}</p>}
            {list.data?.items.map((row) => (
              <article className={styles.row} key={row.id}>
                {row.cover?.pictureUrl && (
                  <img alt="" src={row.cover.pictureUrl} />
                )}
                <div>
                  <h2>{row.title}</h2>
                  <small>
                    {label("meta")} · {label(row.state)} ·{" "}
                    {label("attempts", { count: row.attempts })} {row.cefr}
                  </small>
                </div>
                {row.state === "active" ? (
                  <Link to={sessionUrl(row.sessionId)}>{label("resume")}</Link>
                ) : (
                  <button onClick={() => setParams({ set: row.id })}>
                    {label("view")}
                  </button>
                )}
                {row.lastResult && (
                  <Link to={sessionUrl(row.lastResult)}>
                    {label("sessionResult")}
                  </Link>
                )}
              </article>
            ))}
          </div>
          {list.data && !list.data.total && <p>{label("empty")}</p>}
          {!!list.data?.total && (
            <Pagination
              {...{
                page,
                pageSize,
                totalItems: list.data.total,
                onPageChange: setPage,
                onPageSizeChange: (n) => {
                  setSize(n);
                  setPage(1);
                },
              }}
            />
          )}
        </>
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
