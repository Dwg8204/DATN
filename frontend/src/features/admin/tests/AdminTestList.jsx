import { House, Search } from 'lucide-react';
import { useUiTranslation } from '../../../i18n/useUiTranslation';
import Pagination from '../../../components/common/Pagination';
import StatusBadge from '../components/StatusBadge';
import { formatAdminDate } from '../utils/testManagerHelpers';
import styles from './TestManagerPage.module.css';
export default function AdminTestList({typeLabel,
  filters,
  setFilter,
  sections,
  from,
  to,
  totalItems,
  addTest,
  visibleTests,
  actions,
  page,
  pageSize,
  setPage,
  setPageSize,
  extra,
  filter,
  children,
  sectionKey = 'section',
  sectionLabel = (value) => value,
}) {
  const ui = useUiTranslation();
  return (
    <section className={styles.card}>
      <header>
        {sections.length > 0 && <nav className={styles.parts}>
          {sections.map((section) => (
            <button
              className={filters[sectionKey] === section ? styles.activePart : ''}
              onClick={() => setFilter(sectionKey, section)}
              key={section}
            >
              {sectionLabel(section)}
            </button>
          ))}
        </nav>}
        <div className={styles.tools}>
          <span>
            {from}-{to} {ui('of') + ' '}
            {totalItems}
          </span>
          <label>
            <Search />
            <input
              placeholder={ui('Search')}
              value={filters.query}
              onChange={(event) => setFilter('query', event.target.value)}
            />
          </label>
          <button className={styles.add} onClick={addTest}>
            <House />
            <span>{ui('Add new')}</span>
          </button>
        </div>
        {filter}
      </header>
      <div className={styles.scroll}>
        <table>
          <thead>
            <tr>
              {!typeLabel && <th><input type="checkbox" /></th>}
              <th>{ui('Name')}</th>
              <th>{ui('Status')}</th>
              <th>{ui('Date Added')}</th>
              <th>{ui('Attempt')}</th>
              <th>{typeLabel ?? ui('Questions Type')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visibleTests.map((test) => (
              <tr key={test.id}>
                {!typeLabel && <td><input type="checkbox" /></td>}
                <td>
                  {test.name}
                  {extra?.(test)}
                </td>
                <td>
                  <StatusBadge status={test.status} />
                </td>
                <td>{test.dateAdded ? formatAdminDate(test.dateAdded) : ''}</td>
                <td>{test.attempts}</td>
                <td>
                  <span className={styles.type}>{test.questionType}</span>
                </td>
                <td>{actions(test)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mobileTestList">
        {visibleTests.map((test) => (
          <article className="mobileTestCard" key={test.id}>
            <header>
              <div>
                <small>{test.section}</small>
                <h3>{test.name}</h3>
                {extra?.(test)}
              </div>
              <StatusBadge status={test.status} />
            </header>
            <dl>
              <div>
                <dt>{ui('Date Added')}</dt>
                <dd>{test.dateAdded ? formatAdminDate(test.dateAdded) : ''}</dd>
              </div>
              <div>
                <dt>{ui('Attempts')}</dt>
                <dd>{test.attempts}</dd>
              </div>
              <div>
                <dt>{typeLabel ?? ui('Type')}</dt>
                <dd>{test.questionType}</dd>
              </div>
            </dl>
            {actions(test)}
          </article>
        ))}
      </div>
      {children}
      <Pagination
        page={page}
        totalItems={totalItems}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />
    </section>
  );
}
