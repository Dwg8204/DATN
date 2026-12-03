import AuthPrivacyPage from '../features/auth/pages/AuthPrivacyPage';
import { VerifyEmailPage, OAuthCompletePage, ConnectionsPage } from '../features/auth/pages/IdentityPages';
import FullTestResults from '../features/full-test/FullTestResults';
import Catalog from '../features/full-test/Catalog';
import FullTestOverview from '../features/full-test/Overview';
import SessionPage from '../features/full-test/SessionPage';
import MainLayout from '../components/layout/MainLayout';
import TestLayout from '../components/layout/TestLayout';
import HomePage from '../pages/HomePage';
import IntroductionPage from '../pages/IntroductionPage';
import NotFoundPage from '../pages/NotFoundPage';
import LoginPage from '../features/auth/pages/LoginPage';
import SignupPage from '../features/auth/pages/SignupPage';
import ForgotPasswordEmailPage from '../features/auth/pages/ForgotPasswordEmailPage';
import ForgotPasswordOTPPage from '../features/auth/pages/ForgotPasswordOTPPage';
import ForgotPasswordResetPage from '../features/auth/pages/ForgotPasswordResetPage';
import GrammarVocabOverviewPage from '../features/grammar_vocab/pages/GrammarVocabOverviewPage';
import GrammarVocabResultPage from '../features/grammar_vocab/pages/GrammarVocabResultPage';
import TestListPage from '../pages/TestListPage';
import ProfilePage from '../features/profile/pages/ProfilePage';
import MistakeReviewPage from '../features/personalization/components/MistakeReviewPage';
import WeeklyReportPage from '../features/personalization/components/WeeklyReportPage';
import ReportsPage from '../features/personalization/components/ReportsPage';
import NotificationsPage from '../features/profile/pages/NotificationsPage';
import LearningHistoryPage from '../features/profile/pages/LearningHistoryPage';
import ChangePasswordPage from '../features/profile/pages/ChangePasswordPage';
import { practiceRoutes } from '../features/practice-exam/practiceRoutes';
import { writingMainRoutes, writingTestRoutes } from '../features/writing/writingRoutes';
import { listeningMainRoutes, listeningTestRoutes } from '../features/module-listening/listeningRoutes';
import { speakingMainRoutes, speakingTestRoutes } from '../features/module-speaking/speakingRoutes';
import { grammarVocabRoutes } from '../features/grammar_vocab/grammarVocabRoutes';
import { readingMainRoutes, readingTestRoutes } from '../features/module-reading/readingRoutes';
import FlashcardPage from '../features/module-reading/pages/FlashcardPage';
import { adminRoutes } from '../features/admin/adminRoutes';
import { dictationRoutes } from '../features/dictation/dictationRoutes';
import RoleGuard from '../features/auth/components/RoleGuard';
import AttemptRoleGuard from '../features/test-attempts/components/AttemptRoleGuard.jsx';
import DashboardRoute from '../features/profile/routes/DashboardRoute';

export const appRoutes = [
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { path: 'privacy', element: <AuthPrivacyPage /> },
      { path: 'data-deletion', element: <AuthPrivacyPage deletion /> },
      { path: 'auth/verify-email', element: <VerifyEmailPage /> },
      { path: 'auth/complete', element: <OAuthCompletePage /> },
      { path: 'account/connections', element: <RoleGuard allowedRoles={['ADMIN', 'STUDENT']}><ConnectionsPage /></RoleGuard> },
      {
        index: true,
        element: <HomePage />,
      },
      {
        path: 'login',
        element: <LoginPage />,
      },
      {
        path: 'signup',
        element: <SignupPage />,
      },
      {
        path: 'forgot-password',
        element: <ForgotPasswordEmailPage />,
      },
      {
        path: 'forgot-password/verify-otp',
        element: <ForgotPasswordOTPPage />,
      },
      {
        path: 'forgot-password/reset',
        element: <ForgotPasswordResetPage />,
      },
      {
        path: 'profile',
        element: <ProfilePage />,
      },
      {
        path: 'profile/notifications',
        element: <RoleGuard allowedRoles={['ADMIN', 'STUDENT']}><NotificationsPage /></RoleGuard>,
      },
      {
        path: 'profile/mistakes',
        element: <RoleGuard allowedRoles={['STUDENT']}><MistakeReviewPage /></RoleGuard>,
      },
      {
        path: 'profile/reports/:id',
        element: <RoleGuard allowedRoles={['STUDENT']}><WeeklyReportPage /></RoleGuard>,
      },
      {
        path: 'profile/reports',
        element: <RoleGuard allowedRoles={['STUDENT']}><ReportsPage /></RoleGuard>,
      },
      {
        path: 'profile/history',
        element: <LearningHistoryPage />,
      },
      {
        path: 'profile/change-password',
        element: <ChangePasswordPage />,
      },
      {
        path: 'profile/dashboard',
        element: <DashboardRoute />,
      },
      {
        path: 'grammar-vocab/overview',
        element: <GrammarVocabOverviewPage />,
      },
      {
        path: 'grammar-vocab/result',
        element: <AttemptRoleGuard><GrammarVocabResultPage /></AttemptRoleGuard>,
      },
      {
        path: 'vocab',
        element: <FlashcardPage />,
      },
      {
        path: ':skill/tests',
        element: <TestListPage purpose="EXAM" />,
      },
      {
        path: ':skill/practice',
        element: <TestListPage purpose="PRACTICE" />,
      },
      { path: 'full-test/overview', element: <FullTestOverview /> },
      { path: 'full-test/tests', element: <Catalog key="exam" purpose="EXAM" /> },
      { path: 'full-test/practice', element: <Catalog key="practice" purpose="PRACTICE" /> },
      { path: 'full-test/result/:id', element: <RoleGuard allowedRoles={['STUDENT', 'ADMIN']}><FullTestResults /></RoleGuard> },
      { path: 'full-test/session/:id', element: <RoleGuard allowedRoles={['STUDENT', 'ADMIN']}><SessionPage /></RoleGuard> },
      ...listeningMainRoutes,
      ...speakingMainRoutes,
      ...readingMainRoutes,
      ...practiceRoutes,
      ...writingMainRoutes,
      ...dictationRoutes,
      {
        path: '*',
        element: <NotFoundPage />,
      },
    ],
  },
  {
    path: '/:skill/introduction',
    element: <RoleGuard allowedRoles={['STUDENT']}><TestLayout /></RoleGuard>,
    children: [
      {
        index: true,
        element: <IntroductionPage />,
      },
    ],
  },
  ...listeningTestRoutes,
  ...speakingTestRoutes,
  ...readingTestRoutes,
  ...grammarVocabRoutes,
  ...writingTestRoutes,
  ...adminRoutes,
];
