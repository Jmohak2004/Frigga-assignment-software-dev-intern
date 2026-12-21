import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.jsx';
import { AuthProvider } from '../src/auth/AuthContext.jsx';

const signedIn = { 'GET /auth/me': { user: { id: 'u1', name: 'Asha' } } };
const item = {
  id: 'i1',
  version: 3,
  name: 'api.example.com TLS',
  type: 'certificate',
  environment: 'production',
  hostname: 'api.example.com',
  owner: 'Platform',
  notes: '',
  expiresOn: '2027-03-01',
  noticeDays: 30,
  renewBy: '2027-01-30',
  daysLeft: 12,
  status: 'due',
  renewals: [],
};
const listOf = (items, more) => ({
  items,
  counts: { all: items.length, expired: 0, due: items.length, ok: 0 },
  page: 1,
  pageCount: 1,
  ...more,
});
const failure = (status, message, fields) => ({ status, body: { error: { message, fields } } });

/**
 * Renders the whole app against a fake API: a map of "METHOD /path" to a body, a failure, or a
 * function that returns the response.
 */
function open(path, routes) {
  const fetch = vi.fn(async (url, { method }) => {
    const reply = routes[`${method} ${url.replace('/api', '')}`];
    if (!reply) throw new Error(`Unexpected request: ${method} ${url}`);
    if (typeof reply === 'function') return reply();
    const { status = 200, body = reply } = reply.status >= 400 ? reply : {};
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal('fetch', fetch);
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
  return {
    user: userEvent.setup(),
    sent: (method) =>
      fetch.mock.calls.filter(([, o]) => o.method === method).map(([, o]) => JSON.parse(o.body)),
    urls: () => fetch.mock.calls.map(([url]) => url),
  };
}

describe('signing in', () => {
  it('returns the user to the page they asked for', async () => {
    const { user } = open('/items/i1', {
      'GET /auth/me': failure(401, 'Sign in to continue.'),
      'POST /auth/login': { user: { id: 'u1', name: 'Asha' } },
      'GET /items/i1': { item },
    });
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: item.name })).toBeVisible();
  });

  it('attaches server errors to their fields', async () => {
    const { user } = open('/register', {
      'GET /auth/me': failure(401, 'Sign in to continue.'),
      'POST /auth/register': failure(400, 'Some fields need attention.', {
        password: 'Use at least 10 characters.',
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(screen.getByLabelText('Password')).toBeInvalid());
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      /Use at least 10 characters\.$/,
    );
  });

  it('shows the sign-in page when the session expires mid-use', async () => {
    open('/', { ...signedIn, 'GET /items?': failure(401, 'Sign in to continue.') });
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
  });
});

describe('the list', () => {
  it('shows items, and requests the chosen status', async () => {
    const { user, urls } = open('/', {
      ...signedIn,
      'GET /items?': listOf([item]),
      'GET /items?status=expired': listOf([]),
    });
    expect(await screen.findByText('12 days left')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Expired/ }));
    expect(await screen.findByText('Nothing matches these filters.')).toBeVisible();
    expect(urls()).toContain('/api/items?status=expired');
  });

  it('offers a retry when loading fails', async () => {
    const routes = { ...signedIn, 'GET /items?': failure(503, 'The database is unavailable.') };
    const { user } = open('/', routes);
    expect(await screen.findByRole('alert')).toHaveTextContent('The database is unavailable.');
    routes['GET /items?'] = listOf([item]);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(item.name)).toBeVisible();
  });
});

describe('pages of the list', () => {
  const pages = () => screen.queryByRole('navigation', { name: 'Pages' });

  it('hides the page controls when everything fits on one page', async () => {
    open('/', { ...signedIn, 'GET /items?': listOf([item]) });
    expect(await screen.findByText('12 days left')).toBeVisible();
    expect(pages()).not.toBeInTheDocument();
  });

  it('shows where you are, and cannot go back from the first page', async () => {
    open('/', { ...signedIn, 'GET /items?': listOf([item], { pageCount: 3 }) });
    const nav = await screen.findByRole('navigation', { name: 'Pages' });
    expect(nav).toHaveTextContent('Page 1 of 3');
    expect(within(nav).getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('cannot go forward from the last page', async () => {
    open('/?page=3', {
      ...signedIn,
      'GET /items?page=3': listOf([item], { page: 3, pageCount: 3 }),
    });
    const nav = await screen.findByRole('navigation', { name: 'Pages' });
    expect(nav).toHaveTextContent('Page 3 of 3');
    expect(within(nav).getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: 'Previous' })).toBeEnabled();
  });

  it('requests the next page', async () => {
    const { user, urls } = open('/', {
      ...signedIn,
      'GET /items?': listOf([item], { pageCount: 3 }),
      'GET /items?page=2': listOf([item], { page: 2, pageCount: 3 }),
    });
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page 2 of 3')).toBeVisible();
    expect(urls()).toContain('/api/items?page=2');
  });

  it('requests the previous page', async () => {
    const { user, urls } = open('/?page=2', {
      ...signedIn,
      'GET /items?page=2': listOf([item], { page: 2, pageCount: 3 }),
      'GET /items?page=1': listOf([item], { page: 1, pageCount: 3 }),
    });
    await user.click(await screen.findByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('Page 1 of 3')).toBeVisible();
    expect(urls()).toContain('/api/items?page=1');
  });

  it('starts again from the first page when a filter changes', async () => {
    const { user, urls } = open('/?page=2', {
      ...signedIn,
      'GET /items?page=2': listOf([item], { page: 2, pageCount: 3 }),
      'GET /items?status=expired': listOf([]),
      'GET /items?status=expired&type=domain': listOf([]),
    });
    await user.click(await screen.findByRole('button', { name: /Expired/ }));
    expect(await screen.findByText('Nothing matches these filters.')).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Type'), 'domain');
    await waitFor(() => expect(urls()).toContain('/api/items?status=expired&type=domain'));
    expect(urls().filter((url) => url.includes('page='))).toEqual(['/api/items?page=2']);
  });
});

describe('an item', () => {
  const lookup = (certificate) => ({
    certificate: { hostname: item.hostname, issuer: 'Test CA', trusted: true, ...certificate },
  });

  it('uses a newer live certificate to fill in the renewal', async () => {
    const { user, sent } = open('/items/i1', {
      ...signedIn,
      'GET /items/i1': { item },
      'POST /certificates/lookups': lookup({ expiresOn: '2027-06-01' }),
      'POST /items/i1/renewals': { item },
    });
    await user.click(await screen.findByRole('button', { name: 'Check live certificate' }));
    expect(await screen.findByText(/looks renewed/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Use this date' }));
    await user.click(screen.getByRole('button', { name: 'Record renewal' }));
    await waitFor(() =>
      expect(sent('POST')).toContainEqual({ version: 3, newExpiresOn: '2027-06-01', note: '' }),
    );
  });

  it('sends a double-clicked renewal once', async () => {
    const { user, sent } = open('/items/i1', {
      ...signedIn,
      'GET /items/i1': { item },
      // Still waiting for the server when the second click arrives.
      'POST /items/i1/renewals': () => new Promise(() => {}),
    });
    await user.type(await screen.findByLabelText('New expiry date'), '2027-06-01');
    await user.dblClick(screen.getByRole('button', { name: 'Record renewal' }));
    await waitFor(() => expect(sent('POST')).toHaveLength(1));
  });

  it('warns when the live certificate is older than the record', async () => {
    const { user } = open('/items/i1', {
      ...signedIn,
      'GET /items/i1': { item },
      'POST /certificates/lookups': lookup({ expiresOn: '2027-01-01' }),
    });
    await user.click(await screen.findByRole('button', { name: 'Check live certificate' }));
    expect(await screen.findByText(/may not be deployed/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Use this date' })).not.toBeInTheDocument();
  });

  it('says why the live certificate could not be read', async () => {
    const { user } = open('/items/i1', {
      ...signedIn,
      'GET /items/i1': { item },
      'POST /certificates/lookups': failure(502, 'api.example.com could not be found in DNS.'),
    });
    await user.click(await screen.findByRole('button', { name: 'Check live certificate' }));
    const problem = await screen.findByRole('alert');
    expect(problem).toHaveTextContent('api.example.com could not be found in DNS.');
    expect(screen.getByRole('status')).toContainElement(problem);
    expect(screen.queryByRole('button', { name: 'Use this date' })).not.toBeInTheDocument();
  });

  it('shows the problem with the hostname rather than the generic form message', async () => {
    const { user } = open('/items/i1', {
      ...signedIn,
      'GET /items/i1': { item },
      'POST /certificates/lookups': failure(400, 'Some fields need attention.', {
        hostname: 'Only hosts on the public internet can be checked.',
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Check live certificate' }));
    const problem = await screen.findByRole('alert');
    expect(problem).toHaveTextContent('Only hosts on the public internet can be checked.');
    expect(problem).not.toHaveTextContent('Some fields need attention.');
    expect(screen.queryByRole('button', { name: 'Use this date' })).not.toBeInTheDocument();
  });

  it('offers a reload when someone else changed the item first', async () => {
    const { user } = open('/items/i1', {
      ...signedIn,
      'GET /items/i1': { item },
      'POST /items/i1/renewals': failure(409, 'This item has changed since you opened it.'),
    });
    await user.click(await screen.findByRole('button', { name: 'Record renewal' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('button', { name: 'Reload' })).toBeVisible();
  });
});

describe('the item form', () => {
  it('sends the version it was opened with, and drops a hostname that no longer applies', async () => {
    const { user, sent } = open('/items/i1/edit', {
      ...signedIn,
      'GET /items/i1': { item },
      'PUT /items/i1': { item },
    });
    await user.selectOptions(await screen.findByLabelText('Type'), 'domain');
    await user.clear(screen.getByLabelText('Notice period (days)'));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(sent('PUT')).toHaveLength(1));
    expect(sent('PUT')[0]).toMatchObject({
      version: 3,
      type: 'domain',
      hostname: '',
      noticeDays: null,
    });
  });
});
