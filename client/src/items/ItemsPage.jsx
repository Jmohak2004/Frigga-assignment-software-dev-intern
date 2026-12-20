import { Link, useSearchParams } from 'react-router';
import { FormError } from '../components/FormError.jsx';
import { describeDaysLeft, formatDay } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';
import { ENVIRONMENTS, SORTS, STATUSES, toOptions, TYPES } from './options.jsx';

const TABS = { '': 'All', ...STATUSES };

/** The filters live in the URL, so a view can be bookmarked, shared and reached with Back. */
export function ItemsPage() {
  const [params, setParams] = useSearchParams();
  const { data, error, loading, reload } = useLoad(`/items?${params}`);
  const status = params.get('status') ?? '';

  function setParam(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    setParams(next);
  }

  function handleSearch(event) {
    event.preventDefault();
    setParam('q', new FormData(event.currentTarget).get('q').trim());
  }

  return (
    <>
      <div className="page-head">
        <h1>Renewals</h1>
        <Link to="/items/new" className="button primary">
          Add item
        </Link>
      </div>

      <div className="tabs" role="group" aria-label="Filter by status">
        {Object.entries(TABS).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`tab ${value}`}
            aria-pressed={status === value}
            onClick={() => setParam('status', value)}
          >
            <span className="count">{data?.counts[value || 'all'] ?? '–'}</span> {label}
          </button>
        ))}
      </div>

      <div className="filters">
        {/* Keyed by the query so the box follows the URL when the user goes back. */}
        <form role="search" key={params.get('q')} onSubmit={handleSearch}>
          <input
            type="search"
            name="q"
            aria-label="Search name, hostname or owner"
            placeholder="Name, hostname or owner"
            defaultValue={params.get('q') ?? ''}
            maxLength={100}
          />
          <button>Search</button>
        </form>
        <select
          aria-label="Type"
          value={params.get('type') ?? ''}
          onChange={(event) => setParam('type', event.target.value)}
        >
          <option value="">All types</option>
          {toOptions(TYPES)}
        </select>
        <select
          aria-label="Environment"
          value={params.get('environment') ?? ''}
          onChange={(event) => setParam('environment', event.target.value)}
        >
          <option value="">All environments</option>
          {toOptions(ENVIRONMENTS)}
        </select>
        <select
          aria-label="Sort by"
          value={params.get('sort') ?? 'expiry'}
          onChange={(event) => setParam('sort', event.target.value)}
        >
          {toOptions(SORTS)}
        </select>
      </div>

      <FormError error={error}>
        <button type="button" onClick={reload}>
          Try again
        </button>
      </FormError>
      {!data && loading && <p className="muted">Loading…</p>}
      {data && (
        <div aria-busy={loading}>
          {data.items.length > 0 ? (
            <ItemList items={data.items} />
          ) : (
            <EmptyState filtered={params.size > 0} />
          )}
          <Pagination {...data} onChange={(page) => setParam('page', String(page))} />
        </div>
      )}
    </>
  );
}

function ItemList({ items }) {
  return (
    <ul className="items">
      {items.map((item) => (
        <li key={item.id} className={`item ${item.status}`}>
          <div className="item-name">
            <Link to={`/items/${item.id}`}>{item.name}</Link>
            <p className="muted">
              {[TYPES[item.type], ENVIRONMENTS[item.environment], item.owner]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="item-date">
            <strong>{describeDaysLeft(item.daysLeft)}</strong>
            <p className="muted">
              {formatDay(item.expiresOn)}
              {item.status === 'ok' && `, renew from ${formatDay(item.renewBy)}`}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function EmptyState({ filtered }) {
  if (filtered) {
    return (
      <div className="empty">
        <p>Nothing matches these filters.</p>
        <Link to="/">Clear filters</Link>
      </div>
    );
  }
  return (
    <div className="empty">
      <p>
        Nothing is being tracked yet. Start with the certificate you would least like to forget.
      </p>
      <Link to="/items/new">Add your first item</Link>
    </div>
  );
}

function Pagination({ page, pageCount, onChange }) {
  if (pageCount === 1 && page === 1) return null;
  return (
    <nav className="pagination" aria-label="Pages">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </button>
      <span>
        Page {page} of {pageCount}
      </span>
      <button type="button" disabled={page >= pageCount} onClick={() => onChange(page + 1)}>
        Next
      </button>
    </nav>
  );
}
