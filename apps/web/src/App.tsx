import { useQuery } from '@tanstack/react-query';
import type { AuthUser, UserRole } from '@clearledger/shared';
import { ApiError, getCurrentUser } from './api/auth.js';
import { AppShell } from './components/AppShell.js';
import { AuditPage } from './pages/AuditPage.js';
import { BusinessesPage } from './pages/BusinessesPage.js';
import { CaseDetailPage } from './pages/CaseDetailPage.js';
import { CasesPage } from './pages/CasesPage.js';
import { BusinessOnboardingPage } from './pages/BusinessOnboardingPage.js';
import { GoogleRegistrationPage } from './pages/GoogleRegistrationPage.js';
import { LoginPage } from './pages/LoginPage.js';
import styles from './App.module.css';
import { usePathname } from './router.js';

const allRoles: UserRole[] = ['admin', 'analyst', 'auditor'];

const pages = [
  {
    path: '/dashboard',
    title: 'Overview',
    roles: allRoles,
    description: 'Your role-based starting point for the ClearLedger workbench.',
    phase: 'Phase 2 foundation',
  },
  {
    path: '/cases',
    title: 'Cases',
    roles: allRoles,
    description: 'Review the work queue and follow decisions through resolution.',
    phase: 'Case management',
  },
  {
    path: '/businesses',
    title: 'Businesses',
    roles: ['admin', 'analyst'] as UserRole[],
    description: 'Start onboarding a business or resume a saved draft.',
    phase: 'Business onboarding',
  },
  {
    path: '/rules',
    title: 'Rules',
    roles: ['admin'] as UserRole[],
    description: 'Manage the risk rules used by the screening workbench.',
    phase: 'Rule management arrives in Phase 6',
  },
  {
    path: '/audit',
    title: 'Audit trail',
    roles: ['admin', 'auditor'] as UserRole[],
    description: 'Review the immutable record of compliance decisions.',
    phase: 'Immutable audit trail',
  },
] as const;

const roleDescriptions: Record<UserRole, string> = {
  admin: 'Manage workbench settings and oversee compliance operations.',
  analyst: 'Review business profiles and work assigned cases.',
  auditor: 'Read-only access to cases and the audit trail.',
};

function LoadingPage({ message }: { message: string }) {
  return (
    <main className={styles.centeredPage}>
      <p role="status">{message}</p>
    </main>
  );
}

function ErrorPage({ onRetry }: { onRetry: () => void }) {
  return (
    <main className={styles.centeredPage}>
      <section className={styles.messageCard} aria-labelledby="connection-title">
        <p className={styles.eyebrow}>Connection issue</p>
        <h1 id="connection-title">Can’t verify your session</h1>
        <p>The API did not respond as expected. Check the connection and try again.</p>
        <button className={styles.secondaryButton} onClick={onRetry} type="button">
          Try again
        </button>
      </section>
    </main>
  );
}

function WorkspacePage({ user, path }: { user: AuthUser; path: string }) {
  const page = pages.find((candidate) => candidate.path === path);

  if (!page) {
    return (
      <section className={styles.messageCard} aria-labelledby="not-found-title">
        <p className={styles.eyebrow}>Page not found</p>
        <h2 id="not-found-title">This page isn’t available</h2>
        <p>Choose an item from the navigation to return to your workspace.</p>
      </section>
    );
  }

  if (!page.roles.includes(user.role)) {
    return (
      <section className={styles.messageCard} aria-labelledby="forbidden-title" role="alert">
        <p className={styles.eyebrow}>Access restricted</p>
        <h2 id="forbidden-title">You don’t have access to this page</h2>
        <p>
          Your {user.role} role does not include access to {page.title.toLowerCase()}.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.workspaceContent} aria-labelledby="workspace-title">
      <div className={styles.pageHeading}>
        <p className={styles.eyebrow}>{page.phase}</p>
        <h2 id="workspace-title">{page.title}</h2>
        <p>{page.description}</p>
      </div>
      {path === '/dashboard' && (
        <div className={styles.summaryGrid}>
          <article className={styles.summaryCard}>
            <span className={styles.cardLabel}>Signed in as</span>
            <strong>{user.email}</strong>
          </article>
          <article className={styles.summaryCard}>
            <span className={styles.cardLabel}>Your access</span>
            <strong className={styles.roleValue}>{user.role}</strong>
            <p>{roleDescriptions[user.role]}</p>
          </article>
        </div>
      )}
      {user.role === 'auditor' && path !== '/dashboard' && (
        <p className={styles.readOnlyNotice} role="note">
          Auditor access is read-only.
        </p>
      )}
    </section>
  );
}

export default function App() {
  const pathname = usePathname();
  const isLoginPage = pathname === '/login';
  const sessionQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: getCurrentUser,
    enabled: !isLoginPage && pathname !== '/register',
    retry: false,
    staleTime: 30_000,
  });

  if (isLoginPage) {
    return <LoginPage />;
  }

  if (pathname === '/register') {
    return <GoogleRegistrationPage />;
  }

  if (sessionQuery.isPending) {
    return <LoadingPage message="Checking your session…" />;
  }

  if (sessionQuery.isError) {
    if (sessionQuery.error instanceof ApiError && sessionQuery.error.status === 401) {
      return <LoginPage />;
    }

    return <ErrorPage onRetry={() => void sessionQuery.refetch()} />;
  }

  const user = sessionQuery.data;
  const businessDraftMatch = pathname.match(/^\/businesses\/([^/]+)$/);
  const caseDetailMatch = pathname.match(/^\/cases\/([^/]+)$/);
  const isBusinessRoute =
    pathname === '/businesses' || pathname === '/businesses/new' || businessDraftMatch !== null;
  const isRestrictedBusinessRoute = isBusinessRoute && user.role === 'auditor';
  const activePage = pages.find((page) => page.path === pathname);
  const activePath = isBusinessRoute ? '/businesses' : caseDetailMatch ? '/cases' : pathname;
  const title =
    pathname === '/businesses/new' || businessDraftMatch
      ? 'Business onboarding'
      : caseDetailMatch
        ? 'Case details'
        : (activePage?.title ?? 'Workspace');

  return (
    <AppShell activePath={activePath} title={title} user={user}>
      {isRestrictedBusinessRoute ? (
        <WorkspacePage path="/businesses" user={user} />
      ) : pathname === '/businesses' ? (
        <BusinessesPage />
      ) : pathname === '/businesses/new' ? (
        <BusinessOnboardingPage />
      ) : businessDraftMatch ? (
        <BusinessOnboardingPage businessId={businessDraftMatch[1]} />
      ) : pathname === '/cases' ? (
        <CasesPage />
      ) : caseDetailMatch ? (
        <CaseDetailPage caseId={caseDetailMatch[1]} role={user.role} />
      ) : pathname === '/audit' && (user.role === 'admin' || user.role === 'auditor') ? (
        <AuditPage />
      ) : (
        <WorkspacePage path={pathname} user={user} />
      )}
    </AppShell>
  );
}
