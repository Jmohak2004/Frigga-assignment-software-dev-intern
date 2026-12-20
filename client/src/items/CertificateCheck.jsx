import { useState } from 'react';
import { FormError } from '../components/FormError.jsx';
import { api } from '../lib/api.js';
import { formatDay } from '../lib/format.js';
import { useSubmit } from '../lib/useSubmit.js';

const TRUST_PROBLEMS = {
  CERT_HAS_EXPIRED: 'it has expired',
  ERR_TLS_CERT_ALTNAME_INVALID: 'it was issued for a different hostname',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'it is self-signed',
  SELF_SIGNED_CERT_IN_CHAIN: 'its chain ends in a self-signed certificate',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'its certificate chain is incomplete',
};

/**
 * Reads the certificate a host is serving now. With `recordedDate` it also says whether that
 * matches the record, which catches certificates that were renewed but never deployed.
 */
export function CertificateCheck({ hostname, recordedDate, onUseDate }) {
  const [certificate, setCertificate] = useState(null);
  const { submit, busy, error } = useSubmit(async () => {
    setCertificate(null);
    const data = await api('POST', '/certificates/lookups', { body: { hostname } });
    setCertificate(data.certificate);
  });

  // A result or error for a hostname that has since been edited no longer applies.
  const current = certificate?.hostname === hostname.trim().toLowerCase() ? certificate : null;
  const canUseDate = current && (!recordedDate || current.expiresOn > recordedDate);

  return (
    <div className="check">
      <button type="button" disabled={busy || !hostname.trim()} onClick={() => submit()}>
        {busy ? 'Checking…' : 'Check live certificate'}
      </button>
      <div role="status">
        {error && <FormError error={{ message: error.fields?.hostname ?? error.message }} />}
        {current && (
          <div className={`notice ${current.trusted ? '' : 'bad'}`}>
            <p>
              The live certificate expires on <strong>{formatDay(current.expiresOn)}</strong>.
              Issued by {current.issuer}.
            </p>
            {!current.trusted && (
              <p>
                Browsers will not trust it:{' '}
                {TRUST_PROBLEMS[current.trustError] ??
                  `verification failed (${current.trustError})`}
                .
              </p>
            )}
            {recordedDate && <p>{compare(current.expiresOn, recordedDate)}</p>}
            {canUseDate && (
              <button type="button" onClick={() => onUseDate(current.expiresOn)}>
                Use this date
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ISO dates sort the same way as text and as dates.
function compare(live, recorded) {
  if (live === recorded) return 'This matches the recorded date.';
  if (live > recorded) return 'This is later than the recorded date, so it looks renewed.';
  return 'This is earlier than the recorded date. The renewed certificate may not be deployed.';
}
