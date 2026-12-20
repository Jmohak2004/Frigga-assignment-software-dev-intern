import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Field } from '../components/Field.jsx';
import { FormError } from '../components/FormError.jsx';
import { api } from '../lib/api.js';
import { useLoad } from '../lib/useLoad.js';
import { useSubmit } from '../lib/useSubmit.js';
import { CertificateCheck } from './CertificateCheck.jsx';
import { ENVIRONMENTS, toOptions, TYPES } from './options.jsx';

const BLANK = {
  name: '',
  type: 'certificate',
  environment: 'production',
  hostname: '',
  owner: '',
  notes: '',
  expiresOn: '',
  noticeDays: 30,
};

export function NewItemPage() {
  return (
    <>
      <h1>Add item</h1>
      <ItemForm
        initial={BLANK}
        submitLabel="Add item"
        cancelTo="/"
        save={(body) => api('POST', '/items', { body })}
      />
    </>
  );
}

export function EditItemPage() {
  const { id } = useParams();
  const { data, error } = useLoad(`/items/${id}`);

  return (
    <>
      <h1>Edit item</h1>
      <FormError error={error} />
      {data && (
        <ItemForm
          initial={data.item}
          submitLabel="Save changes"
          cancelTo={`/items/${id}`}
          save={(body) =>
            api('PUT', `/items/${id}`, { body: { ...body, version: data.item.version } })
          }
        />
      )}
    </>
  );
}

function ItemForm({ initial, submitLabel, cancelTo, save }) {
  const navigate = useNavigate();
  const [values, setValues] = useState(() =>
    Object.fromEntries(Object.keys(BLANK).map((name) => [name, initial[name]])),
  );
  // Built on the current state, because a certificate check can finish while the user is typing.
  const setValue = (name, value) => setValues((current) => ({ ...current, [name]: value }));
  const isCertificate = values.type === 'certificate';

  const { submit, busy, error } = useSubmit(async () => {
    const { item } = await save({
      ...values,
      hostname: isCertificate ? values.hostname : '',
      // An empty box must reach the API as missing: Number('') would quietly become 0.
      noticeDays: values.noticeDays === '' ? null : Number(values.noticeDays),
    });
    navigate(`/items/${item.id}`, { replace: true });
  });

  const field = (name) => ({
    name,
    error,
    value: values[name],
    onChange: (event) => setValue(name, event.target.value),
  });

  return (
    <form
      className="panel"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <FormError error={error} />
      <Field label="Name" maxLength={120} {...field('name')} />
      <div className="pair">
        <Field label="Type" as="select" {...field('type')}>
          {toOptions(TYPES)}
        </Field>
        <Field label="Environment" as="select" {...field('environment')}>
          {toOptions(ENVIRONMENTS)}
        </Field>
      </div>
      {isCertificate && (
        <>
          <Field
            label="Hostname (optional)"
            hint="Where the certificate is served, such as api.example.com."
            autoCapitalize="none"
            spellCheck={false}
            {...field('hostname')}
          />
          <CertificateCheck
            hostname={values.hostname}
            onUseDate={(expiresOn) => setValue('expiresOn', expiresOn)}
          />
        </>
      )}
      <div className="pair">
        <Field label="Expires on" type="date" {...field('expiresOn')} />
        <Field
          label="Notice period (days)"
          type="number"
          min={0}
          max={365}
          hint="How long before expiry it becomes due."
          {...field('noticeDays')}
        />
      </div>
      <Field label="Owner (optional)" hint="Who renews it." maxLength={80} {...field('owner')} />
      <Field
        label="Notes (optional)"
        as="textarea"
        rows={4}
        maxLength={1000}
        hint="Where it lives and how to renew it. Never paste the secret itself."
        {...field('notes')}
      />
      <div className="actions">
        <Link to={cancelTo} className="button">
          Cancel
        </Link>
        <button className="primary" disabled={busy}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
