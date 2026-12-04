import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RfiUploadPage } from './RfiUploadPage.js';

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

function renderPage(token: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <RfiUploadPage token={token} />
    </QueryClientProvider>,
  );
}

describe('RfiUploadPage', () => {
  it('uploads a supported document and confirms receipt', async () => {
    const token = 'a'.repeat(43);
    let uploaded = false;
    const fetchMock = vi.fn().mockImplementation((path: string, init?: RequestInit) => {
      if (path === `/api/rfi/${token}/document`) {
        uploaded = true;
        return response(200, { received: true });
      }
      if (path === `/api/rfi/${token}`) {
        return response(200, {
          description: 'Upload a synthetic registration document.',
          expiresAt: '2026-12-11T02:00:00.000Z',
          status: uploaded ? 'uploaded' : 'pending',
        });
      }
      throw new Error(`Unexpected request: ${path} ${init?.method ?? 'GET'}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage(token);

    expect(
      await screen.findByText('Upload a synthetic registration document.'),
    ).toBeInTheDocument();
    const file = new File([new Uint8Array([37, 80, 68, 70, 45, 49])], 'registration.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(screen.getByLabelText('Document'), { target: { files: [file] } });
    fireEvent.submit(screen.getByRole('button', { name: 'Upload document' }).closest('form')!);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/rfi/${token}/document`,
        expect.objectContaining({ method: 'POST', credentials: 'include', body: file }),
      );
    });
    expect(
      await screen.findByText('Your document has been received. You can close this page.'),
    ).toBeInTheDocument();
  });

  it('does not present an upload form for expired links', async () => {
    const token = 'b'.repeat(43);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response(200, {
          description: 'Upload an expired test document.',
          expiresAt: '2026-12-03T02:00:00.000Z',
          status: 'expired',
        }),
      ),
    );
    renderPage(token);

    expect(await screen.findByRole('alert')).toHaveTextContent('This request expired');
    expect(screen.queryByLabelText('Document')).not.toBeInTheDocument();
  });
});
