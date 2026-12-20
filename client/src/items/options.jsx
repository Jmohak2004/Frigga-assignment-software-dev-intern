// The values the API accepts, with the words shown for them.
export const TYPES = {
  certificate: 'Certificate',
  domain: 'Domain',
  secret: 'Key or secret',
  licence: 'Licence',
  other: 'Other',
};

export const ENVIRONMENTS = {
  production: 'Production',
  staging: 'Staging',
  development: 'Development',
};

export const STATUSES = {
  expired: 'Expired',
  due: 'Due',
  ok: 'OK',
};

export const SORTS = {
  expiry: 'Soonest expiry',
  name: 'Name',
};

export const toOptions = (labels) =>
  Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
