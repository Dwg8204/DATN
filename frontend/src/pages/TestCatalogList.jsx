import { useTranslation } from 'react-i18next';
import { useUiTranslation } from '../i18n/useUiTranslation';
import PageLoader from '../components/common/PageLoader';
import Pagination from '../components/common/Pagination';
import styles from './TestListPage.module.css';
export default function TestCatalogList({
  purpose,
  visibleTabs,
  activeTab,
  setActiveTab,
  query,
  setQuery,
  skill,
  handleReviewTest,
  startTest,
  isAuthenticated,
  page,
  pageSize,
  setPage,
  setPageSize,
  title,
  beforeList,
  filter,
  firstCard,
  tests,
  totalItems,
  loading,
  error,
  emptyState,
  afterList,
}) {
  const ui = useUiTranslation();
  const { t } = useTranslation();
  return (
    <div className={styles.page}>
      <div className={styles.titleContainer}>
        <span className={styles.title}>{title}</span>
      </div>

      {visibleTabs?.length > 0 && (
        <div className={styles.tabsBox}>
          <div className={styles.tabsLabel}>
            {purpose === 'PRACTICE' ? t('practice.choosePart') : t('common.fullTest')}
          </div>
          <div className={styles.tabsContainer}>
            {visibleTabs.map((tab) => (
              <div
                key={tab.id}
                className={`${styles.tabItem} ${activeTab === tab.id ? styles.tabItemActive : styles.tabItemInactive}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span className={styles.tabText}>{ui(tab.label)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {beforeList}
      <div className={styles.mainContent}>
        <div className={styles.testSection}>
          <div className={styles.searchRow}>
            <div className={styles.searchInputContainer}>
              <div className={styles.searchInputWrapper}>
                <svg
                  className={styles.searchIcon}
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <circle
                    cx="11"
                    cy="11"
                    r="7"
                    stroke="var(--text-primary)"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M20 20L16 16"
                    stroke="var(--text-primary)"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <input
                  type="text"
                  className={styles.searchInput}
                  placeholder={t('common.search')}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>
            {filter}
            <button className={styles.searchBtn}>
              <span className={styles.searchBtnText}>{t('common.search')}</span>
            </button>
          </div>

          <div className={styles.gridContainer}>
            <div className={styles.gridRow}>
              {firstCard}{emptyState}
              {tests.map((test) => (
                <div key={test.id} className={styles.testCard}>
                  <div className={styles.cardTop}>
                    <div className={styles.cardTitle}>{ui(test.title)}</div>
                    <div className={styles.cardInfoRow}>
                      <div className={styles.cardImageWrapper}>
                        <img
                          className={styles.cardImage}
                          src={test.pictureUrl || 'https://placehold.co/157x79'}
                          alt={ui('Thumbnail')}
                        />
                      </div>
                      {test.status === 'completed' && !test.hideStats ? (
                        <div className={styles.cardDetails}>
                          <div className={styles.cardDesc}>{test.desc}</div>
                          <div className={styles.statsList}>
                            <div className={styles.statItem}>
                              <span className={styles.statLabel}>{t('common.submitted')}:</span>
                              <span className={styles.statValue}>{test.submitted}</span>
                            </div>
                            <div className={styles.statItem}>
                              <span className={styles.statLabel}>{t('common.duration')}:</span>
                              <span className={styles.statValue}>{test.duration}</span>
                            </div>
                            <div className={styles.statItem}>
                              <span className={styles.statLabel}>
                                {skill === 'writing'
                                  ? ui('{{value0}}:', { value0: t('common.score') })
                                  : ui('{{value0}}:', { value0: t('common.accuracy') })}
                              </span>
                              <span
                                className={`${styles.statValue} ${test.accuracy == null ? '' : test.accuracy >= 80 ? styles.statValueSuccess : styles.statValueDanger}`}
                              >
                                {test.accuracy == null
                                  ? t('common.awaitingScore')
                                  : ui('{{value0}}%', { value0: test.accuracy })}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className={styles.cardDetails}>
                          <div className={styles.cardDesc}>{test.desc}</div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={styles.cardActions}>
                    {(test.canReview ?? test.status === 'completed') && (
                      <button className={styles.reviewBtn} onClick={() => handleReviewTest(test)}>
                        <span className={styles.reviewBtnText}>{t('common.review')}</span>
                      </button>
                    )}
                    <button className={styles.doTestBtn} onClick={() => void startTest(test)}>
                      <span className={styles.doTestBtnText}>
                        {test.actionLabel ??
                          (test.status === 'inProgress'
                            ? t('common.continue')
                            : test.status === 'completed'
                              ? t('common.tryAgain')
                              : t('common.start'))}
                      </span>
                    </button>
                  </div>

                  <div className={styles.partBadge}>
                    <span className={styles.partBadgeText}>{test.part}</span>
                  </div>

                  {isAuthenticated &&
                    (test.status === 'completed' ? (
                      <div className={styles.statusBadgeCompleted}>
                        <span className={styles.statusBadgeCompletedText}>{t('common.completed')}</span>
                      </div>
                    ) : (
                      <div className={styles.statusBadgeNotStarted}>
                        <span className={styles.statusBadgeNotStartedText}>
                          {test.status === 'inProgress' ? t('common.inProgress') : t('common.notStarted')}
                        </span>
                      </div>
                    ))}
                </div>
              ))}
            </div>
          </div>

          {loading && <PageLoader />}
          {error && <p>{ui.error(error)}</p>}
          <Pagination
            page={page}
            totalItems={totalItems}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
          {afterList}
        </div>
      </div>
    </div>
  );
}
