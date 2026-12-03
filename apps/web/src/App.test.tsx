import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

function response(status: number, body?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('App', () => {
  it('shows the sign-in form when there is no authenticated session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response(401, {
          error: { code: 'unauthenticated', message: 'Authentication is required' },
        }),
      ),
    );

    renderApp();

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
  });

  it('renders only the navigation allowed for the current role', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response(200, {
          user: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            email: 'auditor@clearledger.test',
            role: 'auditor',
          },
        }),
      ),
    );

    renderApp();

    expect(await screen.findByRole('heading', { name: 'Overview', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Audit trail' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Businesses' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Rules' })).not.toBeInTheDocument();
    expect(screen.getByText('Read-only access to cases and the audit trail.')).toBeInTheDocument();
  });

  it('shows an access-denied state when a role opens a restricted route directly', async () => {
    window.history.replaceState({}, '', '/rules');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response(200, {
          user: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            email: 'analyst1@clearledger.test',
            role: 'analyst',
          },
        }),
      ),
    );

    renderApp();

    expect(
      await screen.findByRole('heading', { name: 'You don’t have access to this page' }),
    ).toBeInTheDocument();
  });

  it('submits the login form and enters the dashboard', async () => {
    const fetchMock = vi.fn().mockImplementation((path: string) => {
      if (path === '/auth/me') {
        return response(401, {
          error: { code: 'unauthenticated', message: 'Authentication is required' },
        });
      }

      return response(200, {
        user: {
          id: '550e8400-e29b-41d4-a716-446655440000',
          email: 'admin@clearledger.test',
          role: 'admin',
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderApp();

    fireEvent.change(await screen.findByLabelText('Email address'), {
      target: { value: 'admin@clearledger.test' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'demo-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Overview', level: 2 })).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/auth/login',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
  });
});
