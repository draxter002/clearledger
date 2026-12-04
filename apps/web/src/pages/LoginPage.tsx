import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { loginSchema } from '@clearledger/shared';
import { ApiError, getAuthProviders, signIn } from '../api/auth.js';
import { navigateTo } from '../router.js';
import styles from './LoginPage.module.css';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validationMessage, setValidationMessage] = useState('');
  const queryClient = useQueryClient();
  const providersQuery = useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: getAuthProviders,
    retry: false,
    staleTime: 60_000,
  });
  const loginMutation = useMutation({
    mutationFn: signIn,
    onSuccess: (user) => {
      queryClient.setQueryData(['auth', 'me'], user);
      navigateTo('/dashboard', true);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = loginSchema.safeParse({ email, password });
    if (!result.success) {
      setValidationMessage(result.error.issues[0]?.message ?? 'Enter a valid email and password.');
      return;
    }

    setValidationMessage('');
    loginMutation.mutate(result.data);
  }

  const errorMessage =
    validationMessage ||
    (loginMutation.error instanceof ApiError
      ? loginMutation.error.message
      : loginMutation.isError
        ? 'Sign in failed. Check your connection and try again.'
        : '');
  const oauthError = new URLSearchParams(window.location.search).get('oauthError');
  const oauthErrorMessage =
    oauthError === 'google_cancelled'
      ? 'Google sign-in was cancelled.'
      : oauthError
        ? 'Google sign-in could not be completed. Please try again.'
        : '';

  return (
    <main className={styles.page}>
      <section className={styles.panel} aria-labelledby="login-title">
        <a className={styles.brand} href="/login">
          <span className={styles.brandMark} aria-hidden="true">
            CL
          </span>
          ClearLedger
        </a>
        <p className={styles.eyebrow}>Compliance workbench</p>
        <h1 id="login-title">Welcome back</h1>
        <p className={styles.description}>Sign in to continue to your secure workspace.</p>
        {oauthErrorMessage && (
          <p className={styles.errorMessage} role="alert">
            {oauthErrorMessage}
          </p>
        )}
        {providersQuery.data?.google && (
          <>
            <a className={styles.googleButton} href="/auth/google">
              Continue with Google
            </a>
            <p className={styles.separator}>or sign in with email</p>
          </>
        )}
        {providersQuery.isError && (
          <p className={styles.demoNote} role="status">
            Google sign-in availability could not be checked. Email sign-in is still available.
          </p>
        )}
        {providersQuery.data && !providersQuery.data.google && (
          <p className={styles.demoNote}>
            Google sign-in is unavailable until OAuth credentials are configured.
          </p>
        )}
        <form className={styles.form} onSubmit={submit}>
          <label htmlFor="email">Email address</label>
          <input
            autoComplete="username"
            autoFocus
            id="email"
            name="email"
            onChange={(event) => setEmail(event.currentTarget.value)}
            required
            type="email"
            value={email}
          />
          <label htmlFor="password">Password</label>
          <input
            autoComplete="current-password"
            id="password"
            name="password"
            onChange={(event) => setPassword(event.currentTarget.value)}
            required
            type="password"
            value={password}
          />
          {errorMessage && (
            <p className={styles.errorMessage} role="alert">
              {errorMessage}
            </p>
          )}
          <button disabled={loginMutation.isPending} type="submit">
            {loginMutation.isPending ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className={styles.demoNote}>
          Demo roles: admin, analyst, and auditor. Their accounts use the local{' '}
          <code>DEMO_USER_PASSWORD</code> setting.
        </p>
      </section>
    </main>
  );
}
