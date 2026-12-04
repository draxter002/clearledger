import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { AuthUser, UserRole } from '@clearledger/shared';
import { signOut } from '../api/auth.js';
import { navigateTo } from '../router.js';
import styles from '../App.module.css';

const navigation = [
  { path: '/dashboard', label: 'Overview', roles: ['admin', 'analyst', 'auditor'] },
  { path: '/cases', label: 'Cases', roles: ['admin', 'analyst', 'auditor'] },
  { path: '/businesses', label: 'Businesses', roles: ['admin', 'analyst'] },
  { path: '/rules', label: 'Rules', roles: ['admin'] },
  { path: '/audit', label: 'Audit trail', roles: ['admin', 'auditor'] },
] satisfies Array<{ path: string; label: string; roles: UserRole[] }>;

interface AppShellProps {
  activePath: string;
  title: string;
  user: AuthUser;
  children: ReactNode;
}

export function AppShell({ activePath, title, user, children }: AppShellProps) {
  const queryClient = useQueryClient();
  const mainContentRef = useRef<HTMLElement>(null);
  const logoutMutation = useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['auth', 'me'] });
      navigateTo('/login', true);
    },
  });

  useEffect(() => {
    mainContentRef.current?.focus({ preventScroll: true });
  }, [activePath, title]);

  return (
    <div className={styles.workspace}>
      <a className={styles.skipLink} href="#main-content">
        Skip to main content
      </a>
      <aside className={styles.sidebar}>
        <a className={styles.brand} href="/dashboard">
          <span className={styles.brandMark} aria-hidden="true">
            CL
          </span>
          <span>ClearLedger</span>
        </a>
        <nav className={styles.navigation} aria-label="Primary navigation">
          <ul className={styles.navigationList}>
            {navigation
              .filter((item) => item.roles.includes(user.role))
              .map((item) => (
                <li key={item.path}>
                  <a
                    aria-current={activePath === item.path ? 'page' : undefined}
                    className={`${styles.navigationLink} ${
                      activePath === item.path ? styles.navigationLinkActive : ''
                    }`}
                    href={item.path}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
          </ul>
        </nav>
      </aside>
      <div className={styles.main}>
        <header className={styles.topBar}>
          <div>
            <h1 className={styles.topBarTitle}>{title}</h1>
            <p className={styles.topBarCaption}>Compliance operations workspace</p>
          </div>
          <div className={styles.userControls}>
            <div className={styles.userIdentity}>
              <span className={styles.userEmail}>{user.email}</span>
              <span className={styles.roleBadge}>{user.role}</span>
            </div>
            <button
              className={styles.signOutButton}
              disabled={logoutMutation.isPending}
              onClick={() => logoutMutation.mutate()}
              type="button"
            >
              {logoutMutation.isPending ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
          {logoutMutation.isError && (
            <p className={styles.logoutError} role="alert">
              Sign out failed. Please try again.
            </p>
          )}
        </header>
        <main
          className={styles.content}
          id="main-content"
          ref={mainContentRef}
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
