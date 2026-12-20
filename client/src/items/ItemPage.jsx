import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { Field } from '../components/Field.jsx';
import { FormError } from '../components/FormError.jsx';
import { api } from '../lib/api.js';
import { describeDaysLeft, formatDay } from '../lib/format.js';
import { useLoad } from '../lib/useLoad.js';
import { useSubmit } from '../lib/useSubmit.js';
import { CertificateCheck } from './CertificateCheck.jsx';
import { ENVIRONMENTS, STATUSES, TYPES } from './options.jsx';

export function ItemPage() {
  const { id } = useParams();
  const { data, error, reload } = useLoad(`/items/${id}`);

  if (error) {
    return (
      <>
        <FormError error={error} />
        <Link to="/">Back to renewals</Link>
      </>
    );
  }
  if (!data) return <p className="muted">Loading…</p>;

  const { item } = data;
  return (
    <>
      <p>
        <Link to="/">Back to renewals</Link>
      </p>
      <div className="page-head">
        <h1>{item.name}</h1>
        <div className="actions">
          <Link to={`/items/${id}/edit`} className="button">
            Edit
          </Link>
          <DeleteButton item={item} />
        </div>
      </div>

      <p className={`headline ${item.status}`}>
        <strong>{describeDaysLeft(item.daysLeft)}</strong>
        <span className="badge">{STATUSES[item.status]}</span>
      </p>

      <dl className="facts">
        <Fact label="Expires on">{formatDay(item.expiresOn)}</Fact>
        <Fact label="Renew from">
          {formatDay(item.renewBy)} ({item.noticeDays} days’ notice)
        </Fact>
        <Fact label="Type">{TYPES[item.type]}</Fact>
        <Fact label="Environment">{ENVIRONMENTS[item.environment]}</Fact>
        <Fact label="Hostname">{item.hostname}</Fact>
        <Fact label="Owner">{item.owner}</Fact>
        <Fact label="Notes">{item.notes}</Fact>
      </dl>

      {/* A new version means new data, so the form starts again from it. */}
      <RenewPanel key={item.version} item={item} onChange={reload} />
      <History renewals={item.renewals} />
    </>
  );
}

function Fact({ label, children }) {
  if (!children) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function RenewPanel({ item, onChange }) {
  const [newExpiresOn, setNewExpiresOn] = useState('');
  const [note, setNote] = useState('');
  const { submit, busy, error } = useSubmit(async () => {
    await api('POST', `/items/${item.id}/renewals`, {
      body: { version: item.version, newExpiresOn, note },
    });
    onChange();
  });

  return (
    <section className="panel">
      <h2>Record a renewal</h2>
      {item.hostname && (
        <CertificateCheck
          hostname={item.hostname}
          recordedDate={item.expiresOn}
          onUseDate={setNewExpiresOn}
        />
      )}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <FormError error={error}>
          {error?.status === 409 && (
            <button type="button" onClick={onChange}>
              Reload
            </button>
          )}
        </FormError>
        <div className="pair">
          <Field
            label="New expiry date"
            name="newExpiresOn"
            type="date"
            value={newExpiresOn}
            onChange={(event) => setNewExpiresOn(event.target.value)}
            error={error}
          />
          <Field
            label="Note (optional)"
            name="note"
            maxLength={300}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            error={error}
          />
        </div>
        <div className="actions">
          <button className="primary" disabled={busy}>
            Record renewal
          </button>
        </div>
      </form>
    </section>
  );
}

function History({ renewals }) {
  return (
    <section>
      <h2>Renewal history</h2>
      {renewals.length === 0 && <p className="muted">No renewals recorded yet.</p>}
      <ol className="history">
        {renewals.map((renewal) => (
          <li key={renewal.id}>
            <p>
              Extended from {formatDay(renewal.previousExpiresOn)} to{' '}
              <strong>{formatDay(renewal.newExpiresOn)}</strong>
            </p>
            <p className="muted">
              Recorded{' '}
              {new Date(renewal.renewedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
              {renewal.note && `. ${renewal.note}`}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function DeleteButton({ item }) {
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const { submit, busy, error } = useSubmit(async () => {
    await api('DELETE', `/items/${item.id}`);
    navigate('/', { replace: true });
  });

  return (
    <>
      <button type="button" className="danger" onClick={() => setConfirming(true)}>
        Delete
      </button>
      {confirming && (
        <ConfirmDialog
          title={`Delete ${item.name}?`}
          confirmLabel="Delete item"
          busy={busy}
          onConfirm={() => submit()}
          onCancel={() => setConfirming(false)}
        >
          <p>Its renewal history goes with it. This cannot be undone.</p>
          <FormError error={error} />
        </ConfirmDialog>
      )}
    </>
  );
}
