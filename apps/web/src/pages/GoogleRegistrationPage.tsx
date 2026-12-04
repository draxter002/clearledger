import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { googleRegistrationSchema } from '@clearledger/shared';
import type { GoogleRegistrationInput } from '@clearledger/shared';
import { ApiError, getGoogleRegistrationEmail, registerWithGoogle } from '../api/auth.js';
import { navigateTo } from '../router.js';
import styles from './LoginPage.module.css';

const initialFields: GoogleRegistrationInput = {
  firstName: '',
  lastName: '',
  organization: '',
  jobTitle: '',
  phoneNumber: '',
};

const registrationFields = [
  { name: 'firstName', label: 'First name', type: 'text', autoComplete: 'given-name' },
  { name: 'lastName', label: 'Last name', type: 'text', autoComplete: 'family-name' },
  {
    name: 'organization',
    label: 'Organization',
    type: 'text',
    autoComplete: 'organization',
  },
  { name: 'jobTitle', label: 'Job title', type: 'text', autoComplete: 'organization-title' },
  { name: 'phoneNumber', label: 'Phone number', type: 'tel', autoComplete: 'tel' },
] as const;

export function GoogleRegistrationPage() {
  const [fields, setFields] = useState(initialFields);
  const [validationMessage, setValidationMessage] = useState('');
  const queryClient = useQueryClient();
  const emailQuery = useQuery({
    queryKey: ['auth', 'google-registration'],
    queryFn: getGoogleRegistrationEmail,
    retry: false,
  });
  const registrationMutation = useMutation({
    mutationFn: registerWithGoogle,
    onSuccess: (user) => {
      queryClient.setQueryData(['auth', 'me'], user);
      navigateTo('/dashboard', true);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = googleRegistrationSchema.safeParse(fields);
    if (!result.success) {
      setValidationMessage(
        result.error.issues[0]?.message ?? 'Check the information and try again.',
      );
      return;
    }

    setValidationMessage('');
    registrationMutation.mutate(result.data);
  }

  if (emailQuery.isPending) {
    return (
      <main className={styles.page}>
        <section className={styles.panel} role="status">
          Checking your Google sign-up…
        </section>
      </main>
    );
  }

  if (emailQuery.isError) {
    return (
      <main className={styles.page}>
        <section className={styles.panel} aria-labelledby="registration-expired-title">
          <p className={styles.eyebrow}>Google sign-up</p>
          <h1 id="registration-expired-title">Sign-up session expired</h1>
          <p className={styles.description}>
            Start again with Google to continue creating your account.
          </p>
          <a className={styles.googleButton} href="/auth/google">
            Continue with Google
          </a>
          <a className={styles.backLink} href="/login">
            Back to sign in
          </a>
        </section>
      </main>
    );
  }

  const registrationError =
    validationMessage ||
    (registrationMutation.error instanceof ApiError
      ? registrationMutation.error.message
      : registrationMutation.isError
        ? 'Account creation failed. Check your connection and try again.'
        : '');

  return (
    <main className={styles.page}>
      <section className={styles.panel} aria-labelledby="registration-title">
        <a className={styles.brand} href="/login">
          <span className={styles.brandMark} aria-hidden="true">
            CL
          </span>
          ClearLedger
        </a>
        <p className={styles.eyebrow}>Google sign-up</p>
        <h1 id="registration-title">Complete your profile</h1>
        <p className={styles.description}>
          Google verified <strong>{emailQuery.data}</strong>. Add a few details to create your
          account.
        </p>
        <form className={styles.form} onSubmit={submit}>
          {registrationFields.map((field) => (
            <label key={field.name} htmlFor={field.name}>
              {field.label}
              <input
                autoComplete={field.autoComplete}
                id={field.name}
                name={field.name}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setFields((current) => ({ ...current, [field.name]: value }));
                }}
                required
                type={field.type}
                value={fields[field.name]}
              />
            </label>
          ))}
          {registrationError && (
            <p className={styles.errorMessage} role="alert">
              {registrationError}
            </p>
          )}
          <button disabled={registrationMutation.isPending} type="submit">
            {registrationMutation.isPending ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <p className={styles.demoNote}>
          New accounts receive analyst access. Your role is managed by ClearLedger.
        </p>
        <a className={styles.backLink} href="/login">
          Back to sign in
        </a>
      </section>
    </main>
  );
}
