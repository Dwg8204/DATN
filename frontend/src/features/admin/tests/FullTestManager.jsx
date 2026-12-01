import FullTestEditor from './FullTestEditor';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageLoader from '../../../components/common/PageLoader';
import AdminTestList from './AdminTestList';
import {Eye, Edit3, Send, Trash2} from 'lucide-react';
import api from '../../../services/api';
import { getApiError } from '../../../services/apiError';

import { AdminConfirmDialog } from '../components/AdminFeedback';
import styles from './FullTestManager.module.css';

const base = '/admin/full-tests';
export default function FullTestManager({ listNavigation, filters, page, pageSize, setFilter, setPage, setPageSize }) {
  const { t } = useTranslation();
  const label = (key) => t('fullTestAdmin.' + key);
  const [rows, setRows] = useState(null);
  const [editor, setEditor] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const { purpose, query } = filters;
  useEffect(() => {
    const controller = new AbortController();
    setRows(null);
    setError('');
    api
      .get(base, {
        params: { purpose, search: query, page, pageSize },
        signal: controller.signal,
      })
      .then((res) => {
        if (!controller.signal.aborted) setRows(res.data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(getApiError(err));
      });
    return () => controller.abort();
  }, [purpose, query, page, pageSize, revision]);

  const editing = Boolean(editor);
  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    async function refreshCandidates() {
      try {
        const response = await api.get(base + '/candidates', {params:{purpose}, signal:controller.signal});
        if (!controller.signal.aborted) setEditor(current => current && {...current,candidates:response.data});
      } catch (err) {
        if (!controller.signal.aborted) setError(getApiError(err));
      }
    }
    window.addEventListener('focus',refreshCandidates);
    return () => {
      controller.abort();
      window.removeEventListener('focus',refreshCandidates);
    };
  }, [editing,purpose]);

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(getApiError(err));
    } finally {
      setBusy(false);
    }
  }
  function open(row, preview = false) {
    run(async () => {
      const [choices, details] = await Promise.all([
        api.get(base + '/candidates', { params: { purpose } }),
        row && api.get(base + '/' + row.id + '/preview'),
      ]);
      setEditor({ row: details?.data, preview, candidates: choices.data });
    });
  }
  function save({ id, components, ...form }, publish) {
    run(async () => {
      const body = {
        ...form,
        components: components.map(({ component, snapshotId }) => ({ component, snapshotId })),
      };
      const response = id ? await api.patch(base + '/' + id, body) : await api.post(base, body);
      if (publish) setConfirm({ row: response.data, action: 'publish' });
      setEditor(null);
      setRevision((r) => r + 1);
    });
  }
  function transition() {
    const { row, action } = confirm;
    setConfirm(null);
    run(async () => {
      await api.post(base + '/' + row.id + '/' + action, { version: row.version });
      setRevision((r) => r + 1);
    });
  }
  return (
    <section className={editor ? styles.panel : undefined} aria-busy={busy}>
      {error && <p role="alert">{error}</p>}
      {editor ? (
        <FullTestEditor {...editor} purpose={purpose} busy={busy} save={save} close={() => setEditor(null)} />
      ) : (
        <>
          {listNavigation}
          <AdminTestList typeLabel={label("order")} {...{filters,setFilter,page,pageSize,setPage,setPageSize}}
            sections={[]}
            totalItems={rows?.total ?? 0} from={rows?.total ? (page-1)*pageSize+1 : 0}
            to={Math.min(page*pageSize,rows?.total ?? 0)} addTest={() => open(null)}
            visibleTests={(rows?.tests ?? []).map(row => ({...row,name:row.title,dateAdded:row.created_at,
              section:label(purpose),questionType:row.part_contents.order.map(label).join(' → ')}))}
            extra={row => <small className={styles.flags}>v{row.version} {row.unpublishedChanges && <span>{label('unpublishedChanges')}</span>} {row.warnings > 0 && <span>{label('review')}</span>}
              {row.part_contents.components.length < 5 && label('missing') + ' ' + row.part_contents.order.filter(s => !row.part_contents.components.some(c => c.component === s)).map(label).join(', ')}</small>}
            actions={row => <div className="mobileTestActions">
              <button disabled={busy} aria-label={label('preview')} title={label('preview')} onClick={() => open(row,true)}><Eye/></button>
              {row.status !== 'ARCHIVED' && <>
                <button disabled={busy} aria-label={label('edit')} title={label('edit')} onClick={() => open(row)}><Edit3/></button>
                {(row.status === 'DRAFT' || row.unpublishedChanges) && <button disabled={busy || row.part_contents.components.length !== 5} aria-label={label('publish')} title={label('publish')} onClick={() => setConfirm({row,action:'publish'})}><Send/></button>}
                <button className="deleteAction" disabled={busy} aria-label={label('archive')} title={label('archive')} onClick={() => setConfirm({row,action:'archive'})}><Trash2/></button>
              </>}
            </div>}>
            {!rows && !error && <PageLoader/>}
            {rows?.total === 0 && <p className="mobileEmptyTests">{label('empty')}</p>}
          </AdminTestList>
          <AdminConfirmDialog
            open={Boolean(confirm)}
            title={confirm && label(confirm.action)}
            message={confirm?.row.title}
            confirmLabel={confirm && label(confirm.action)}
            onCancel={() => setConfirm(null)}
            onConfirm={transition}
          />
        </>
      )}
    </section>
  );
}
