const heroImage = 'https://res.cloudinary.com/dkrisyrlh/image/upload/v1784771005/pexels-andy-barbour-6684265_dvbyxl.jpg';
import { catalogAttemptStats } from '../../pages/catalogAttemptStats';
import CommentSection from '../../components/shared/CommentSection/CommentSection';
import RoleGuard from "../auth/components/RoleGuard";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Shuffle, ArrowRight } from "lucide-react";
import TestCatalogList from "../../pages/TestCatalogList";
import listStyles from "../../pages/TestListPage.module.css";

import { useAuth } from "../../context/AuthContext";
import {
  listUrl,
  totalMinutes,
  sessionUrl,
  useLabels,
  useResource,
} from "./model";
import Builder from "./Builder";
import Confirmation from "./Confirmation";
import styles from "./FullTest.module.css";

export function Resume({ purpose }) {
  const { label, skill } = useLabels(),
    { data } = useResource("sessions/active", { purpose });
  return data?.status === "IN_PROGRESS" ? (
    <Link className={styles.resume} to={sessionUrl(data.sessionId)}>
      <strong>{label("resume")} · {data.progress.title || label(purpose)}</strong><progress aria-label={label("resume")} max="5" value={data.children.filter(c=>c.status==="SUBMITTED").length}/>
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
    [page, setPage] = useState(1),
    [pageSize, setSize] = useState(10);
  const list = useResource(custom ? null : "sets", {
    purpose,
    search,
    page,
    pageSize,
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
          <Link className={styles.backLink} to={listUrl(purpose)}>← {label("backList")}</Link>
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
          afterList={<div className={listStyles.commentSectionWrapper}><CommentSection skill="full-test" /></div>}
          beforeList={user && <Resume purpose={purpose}/>}
          firstCard={<section className={styles.randomCard}><Shuffle size={30}/><h2>{label("custom")}</h2><p>{label("customHelp")}</p><div className={styles.actions}>{["random","manual"].map(mode=><button key={mode} className={listStyles.reviewBtn} onClick={()=>setParams({source:"custom",custom:mode})}>{label(mode)}</button>)}</div></section>}
          tests={(list.data?.items ?? []).map(row => ({...row, part:label("meta",{minutes:totalMinutes(row.components)}), pictureUrl:row.cover?.pictureUrl || heroImage,
            ...catalogAttemptStats({...row, estimatedCefr: row.cefr}),
            status:{active:"inProgress",done:"completed",notDone:"notStarted"}[row.state],
            canReview:Boolean(row.lastResult),actionLabel:label(row.state === "active" ? "resume" : "start")}))}
          startTest={row => row.state === "active" ? navigate(sessionUrl(row.sessionId)) : setParams({set:row.id})}
          handleReviewTest={row => navigate(sessionUrl(row.lastResult))}
          isAuthenticated={Boolean(user)} loading={list.loading} error={list.error}
          page={page} pageSize={pageSize} totalItems={list.data?.total ?? 0}
          setPage={setPage} setPageSize={size => {setSize(size); setPage(1);}}
          emptyState={list.data?.total === 0 && <p>{label("empty")}</p>} />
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
