import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RulesPage } from './RulesPage.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

const initialRules = [
  ['11111111-1111-4111-8111-111111111111', 'Country risk tier', 20],
  ['22222222-2222-4222-8222-222222222222', 'Business age', 15],
  ['33333333-3333-4333-8333-333333333333', 'Industry risk', 15],
  ['44444444-4444-4444-8444-444444444444', 'Screening hits', 25],
  ['55555555-5555-4555-8555-555555555555', 'Ownership opacity', 15],
  ['66666666-6666-4666-8666-666666666666', 'Website signals', 10],
].map(([id, name, weight]) => ({
  id: String(id),
  name: String(name),
  weight: Number(weight),
  version: 1,
}));

describe('RulesPage', () => {
  it('previews classification counts and persists a new threshold version', async () => {
    let thresholds = { version: 1, autoApproveBelow: 30, escalateAt: 70 };
    const fetchMock = vi.fn().mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/api/rules/thresholds' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as {
          autoApproveBelow: number;
          escalateAt: number;
        };
        thresholds = {
          ...body,
          version: thresholds.version + 1,
        };
        return response(200, thresholds);
      }
      if (path === '/api/rules') {
        return response(200, { rules: initialRules, thresholds });
      }
      if (path === '/api/simulate') {
        return response(200, {
          sampleSize: 2,
          counts: { auto_approve: 1, review: 1, escalate: 0 },
        });
      }
      throw new Error(`Unexpected API request: ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <RulesPage />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText('Projection based on 2 latest assessments.'),
    ).toBeInTheDocument();
    const autoApproveInput = container.querySelector<HTMLInputElement>('#auto-approve-threshold');
    if (!autoApproveInput) throw new Error('Auto-approval threshold input is missing.');
    fireEvent.change(autoApproveInput, { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save thresholds' }));

    expect(await screen.findByText('Threshold version saved.')).toBeInTheDocument();
    expect(thresholds).toEqual({ version: 2, autoApproveBelow: 25, escalateAt: 70 });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/rules/thresholds',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ autoApproveBelow: 25, escalateAt: 70 }),
      }),
    );
  });
});
