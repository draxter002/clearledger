import { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AuthUser, UserRole } from '@clearledger/shared';
import { ApiError, getCurrentUser } from './api/auth.js';
import { AppShell } from './components/AppShell.js';
import { LoginPage } from './pages/LoginPage.js';
import styles from './App.module.css';
import { usePathname } from './router.js';

const AuditPage = lazy(() =>
  import('./pages/AuditPage.js').then((module) => ({ default: module.AuditPage })),
);
const BusinessesPage = lazy(() =>
  import('./pages/BusinessesPage.js').then((module) => ({ default: module.BusinessesPage })),
);
const BusinessOnboardingPage = lazy(() =>
  import('./pages/BusinessOnboardingPage.js').then((module) => ({
    default: module.BusinessOnboardingPage,
  })),
);
const CaseDetailPage = lazy(() =>
  import('./pages/CaseDetailPage.js').then((module) => ({ default: module.CaseDetailPage })),
);
const CasesPage = lazy(() =>
  import('./pages/CasesPage.js').then((module) => ({ default: module.CasesPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage.js').then((module) => ({ default: module.DashboardPage })),
);
const GoogleRegistrationPage = lazy(() =>
  import('./pages/GoogleRegistrationPage.js').then((module) => ({
    default: module.GoogleRegistrationPage,
  })),
);
const RfiUploadPage = lazy(() =>
  import('./pages/RfiUploadPage.js').then((module) => ({ default: module.RfiUploadPage })),
);
const RulesPage = lazy(() =>
  import('./pages/RulesPage.js').then((module) => ({ default: module.RulesPage })),
);
const OwnershipGraphPage = lazy(() =>
  import('./pages/OwnershipGraphPage.js').then((module) => ({
    default: module.OwnershipGraphPage,
  })),
);

const allRoles: UserRole[] = ['admin', 'analyst', 'auditor'];

const pages = [
  {
    path: '/dashboard',
    title: 'Overview',
    roles: allRoles,
    description: 'Queue health, review throughput, and the latest business risk assessments.',
    phase: 'Operations snapshot',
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
    description: 'Manage the scoring weights, decision thresholds, and threshold simulations.',
    phase: 'Risk configuration',
  },
  {
    path: '/audit',
    title: 'Audit trail',
    roles: ['admin', 'auditor'] as UserRole[],
    description: 'Review the immutable record of compliance decisions.',
    phase: 'Immutable audit trail',
  },
] as const;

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
  const publicRfiToken = pathname.match(/^\/rfi\/([^/]+)$/)?.[1];
  const isPublicRfiPage = publicRfiToken !== undefined;
  const sessionQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: getCurrentUser,
    enabled: !isLoginPage && pathname !== '/register' && !isPublicRfiPage,
    retry: false,
    staleTime: 30_000,
  });

  if (isLoginPage) {
    return <LoginPage />;
  }

  if (pathname === '/register') {
    return (
      <Suspense fallback={<LoadingPage message="Loading account registration…" />}>
        <GoogleRegistrationPage />
      </Suspense>
    );
  }

  if (publicRfiToken !== undefined) {
    return (
      <Suspense fallback={<LoadingPage message="Loading document request…" />}>
        <RfiUploadPage token={publicRfiToken} />
      </Suspense>
    );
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
  const ownershipGraphMatch = pathname.match(/^\/businesses\/([^/]+)\/ownership$/);
  const caseDetailMatch = pathname.match(/^\/cases\/([^/]+)$/);
  const isBusinessRoute =
    pathname === '/businesses' ||
    pathname === '/businesses/new' ||
    businessDraftMatch !== null ||
    ownershipGraphMatch !== null;
  const isRestrictedBusinessRoute =
    isBusinessRoute && user.role === 'auditor' && ownershipGraphMatch === null;
  const activePage = pages.find((page) => page.path === pathname);
  const activePath = isBusinessRoute ? '/businesses' : caseDetailMatch ? '/cases' : pathname;
  const title = ownershipGraphMatch
    ? 'Ownership graph'
    : pathname === '/businesses/new' || businessDraftMatch
      ? 'Business onboarding'
      : caseDetailMatch
        ? 'Case details'
        : (activePage?.title ?? 'Workspace');

  return (
    <AppShell activePath={activePath} title={title} user={user}>
      <Suspense
        fallback={
          <p className={styles.routeLoading} role="status">
            Loading workspace…
          </p>
        }
      >
        {isRestrictedBusinessRoute ? (
          <WorkspacePage path="/businesses" user={user} />
        ) : ownershipGraphMatch ? (
          <OwnershipGraphPage businessId={ownershipGraphMatch[1]!} />
        ) : pathname === '/dashboard' ? (
          <DashboardPage />
        ) : pathname === '/businesses' ? (
          <BusinessesPage />
        ) : pathname === '/businesses/new' ? (
          <BusinessOnboardingPage />
        ) : businessDraftMatch ? (
          <BusinessOnboardingPage businessId={businessDraftMatch[1]} />
        ) : pathname === '/cases' ? (
          <CasesPage />
        ) : pathname === '/rules' && user.role === 'admin' ? (
          <RulesPage />
        ) : caseDetailMatch ? (
          <CaseDetailPage caseId={caseDetailMatch[1]} role={user.role} />
        ) : pathname === '/audit' && (user.role === 'admin' || user.role === 'auditor') ? (
          <AuditPage />
        ) : (
          <WorkspacePage path={pathname} user={user} />
        )}
      </Suspense>
    </AppShell>
  );
}
