import FullTestSkillNavigation from '../tests/FullTestSkillNavigation';
import {useLocation} from 'react-router-dom';
import { useState, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import AdminSidebar from './AdminSidebar';
import AdminTopbar from './AdminTopbar';
import TopicReviewNotice from '../topics/TopicReviewNotice';
import styles from './AdminLayout.module.css';
import './AdminLayoutEnhancements.css';

export default function AdminLayout() {
  const editorPath = useLocation().pathname;
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const prevTheme = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', 'light');
    
    return () => {
      if (prevTheme) {
        document.documentElement.setAttribute('data-theme', prevTheme);
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
    };
  }, []);

  return (
    <div className={`${styles.shell} ${collapsed ? 'adminShellCollapsed' : ''}`}>
      <AdminSidebar collapsed={collapsed} />
      <div className={styles.workspace}>
        <AdminTopbar collapsed={collapsed} onToggleSidebar={() => setCollapsed((value) => !value)} />
        <main className={styles.main}><TopicReviewNotice />{/^\/admin\/tests\/[^/]+\/[^/]+\/edit(?:\/|$)/.test(editorPath) && <FullTestSkillNavigation />}<Outlet /></main>
      </div>
    </div>
  );
}
