import FullTestEditor from './FullTestEditor';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageLoader from '../../../components/common/PageLoader';
import Pagination from '../../../components/common/Pagination';
import api from '../../../services/api';
import { getApiError } from '../../../services/apiError';
import StatusBadge from '../components/StatusBadge';
import { AdminConfirmDialog } from '../components/AdminFeedback';
import styles from './FullTestManager.module.css';

const base = '/admin/full-tests';
export default function FullTestManager({ filters, page, pageSize, setFilter, setPage, setPageSize }) {
  const { t } = useTranslation();
  const label = (key) => t('fullTestAdmin.' + key);
  const [rows, setRows] = useState(null);
  const [editor, setEditor] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const { purpose, query, status } = filters;
  useEffect(() => {
    const controller = new AbortController();
    setRows(null);
    setError('');
    api
      .get(base, {
        params: { purpose, search: query, status: status === 'All' ? undefined : status, page, pageSize },
        signal: controller.signal,
      })
      .then((res) => {
        if (!controller.signal.aborted) setRows(res.data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(getApiError(err));
      });
    return () => controller.abort();
  }, [purpose, query, status, page, pageSize, revision]);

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
    <section className={styles.panel} aria-busy={busy}>
      {error && <p role="alert">{error}</p>}
      {editor ? (
        <FullTestEditor {...editor} purpose={purpose} busy={busy} save={save} close={() => setEditor(null)} />
      ) : (
        <>
          <nav className={styles.actions} aria-label={label('sets')}>
            {['EXAM', 'PRACTICE'].map((value) => (
              <button
                key={value}
                aria-pressed={value === purpose}
                onClick={() => setFilter('purpose', value)}
              >
                {label(value)}
              </button>
            ))}
          </nav>
          <div className={styles.toolbar}>
            <h2>{label('sets')}</h2>
            <input
              aria-label={label('search')}
              placeholder={label('search')}
              value={query}
              onChange={(e) => setFilter('query', e.target.value)}
            />
            <select
              aria-label={label('status')}
              value={status}
              onChange={(e) => setFilter('status', e.target.value)}
            >
              {['All', 'DRAFT', 'PUBLISHED', 'ARCHIVED'].map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
            <button disabled={busy} onClick={() => open(null)}>
              {label('create')}
            </button>
          </div>
          {!rows && !error && <PageLoader />}
          {rows && (
            <>
              <div className={styles.scroll}>
                <table>
                  <thead>
                    <tr>
                      {['title', 'version', 'status', 'attempts', 'actions'].map((k) => (
                        <th key={k}>{label(k)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.tests.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <strong>{row.title}</strong>
                          <small>{row.part_contents.order.map(label).join(' → ')}</small>
                          {row.part_contents.components.length < 5 && (
                            <small>
                              {label('missing')}:{' '}
                              {row.part_contents.order
                                .filter(
                                  (skill) => !row.part_contents.components.some((c) => c.component === skill),
                                )
                                .map(label)
                                .join(', ')}
                            </small>
                          )}
                          {row.warnings > 0 && <small>{label('review')}</small>}
                        </td>
                        <td>v{row.version}</td>
                        <td>
                          <StatusBadge status={row.status} />
                        </td>
                        <td>{row.attempts}</td>
                        <td>
                          <div className={styles.actions}>
                            <button disabled={busy} onClick={() => open(row, true)}>
                              {label('preview')}
                            </button>
                            {row.status !== 'ARCHIVED' && (
                              <>
                                <button disabled={busy} onClick={() => open(row)}>
                                  {label('edit')}
                                </button>
                                {row.status === 'DRAFT' && (
                                  <button
                                    disabled={busy || row.part_contents.components.length !== 5}
                                    onClick={() => setConfirm({ row, action: 'publish' })}
                                  >
                                    {label('publish')}
                                  </button>
                                )}
                                <button
                                  disabled={busy}
                                  onClick={() => setConfirm({ row, action: 'archive' })}
                                >
                                  {label('archive')}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!rows.total && <p>{label('empty')}</p>}
              <Pagination
                {...{
                  page,
                  pageSize,
                  totalItems: rows.total,
                  onPageChange: setPage,
                  onPageSizeChange: setPageSize,
                }}
              />
            </>
          )}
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
