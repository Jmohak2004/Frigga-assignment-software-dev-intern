import { addDays, today } from '../lib/dates.js';
import { badRequest, conflict, notFound } from '../lib/httpError.js';
import { Item } from './item.model.js';
import { STATUSES, statusFilter } from './status.js';

const SORTS = {
  expiry: { expiresOn: 1, _id: 1 },
  name: { name: 1, _id: 1 },
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const withRenewBy = (fields) => ({
  ...fields,
  renewBy: addDays(fields.expiresOn, -fields.noticeDays),
});

/**
 * Returns one page of items, plus how many items match the other filters in each status. The
 * counts ignore the status filter so the interface can show what switching to it would reveal.
 */
export async function listItems(userId, { status, type, environment, q, sort, page, pageSize }) {
  const filter = { userId };
  if (type) filter.type = type;
  if (environment) filter.environment = environment;
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: pattern }, { hostname: pattern }, { owner: pattern }];
  }

  const [items, ...perStatus] = await Promise.all([
    Item.find({ ...filter, ...(status && statusFilter(status)) })
      .select('-renewals')
      .sort(SORTS[sort])
      .collation({ locale: 'en' })
      .skip((page - 1) * pageSize)
      .limit(pageSize),
    ...STATUSES.map((name) => Item.countDocuments({ ...filter, ...statusFilter(name) })),
  ]);

  const counts = Object.fromEntries(STATUSES.map((name, i) => [name, perStatus[i]]));
  counts.all = perStatus.reduce((sum, count) => sum + count, 0);
  return {
    items,
    counts,
    page,
    pageCount: Math.max(1, Math.ceil(counts[status ?? 'all'] / pageSize)),
  };
}

export async function getItem(userId, id) {
  const item = await Item.findOne({ _id: id, userId });
  if (!item) throw notFound('This item does not exist. It may have been deleted.');
  return item;
}

export function createItem(userId, fields) {
  return Item.create({ ...withRenewBy(fields), userId });
}

export function updateItem(userId, id, { version, ...fields }) {
  return updateVersion(userId, id, version, { $set: withRenewBy(fields) });
}

/** Moves the expiry date forward and records the change in the item's history. */
export async function renewItem(userId, id, { version, newExpiresOn, note }) {
  const item = await getItem(userId, id);

  // Check the version first: date advice based on an expiry the user has not seen would mislead.
  if (item.version !== version) throw staleVersion();
  if (newExpiresOn <= item.expiresOn || newExpiresOn <= today()) {
    throw badRequest('Some fields need attention.', {
      newExpiresOn: 'Choose a future date later than the current expiry.',
    });
  }

  return updateVersion(userId, id, version, {
    $set: { expiresOn: newExpiresOn, renewBy: addDays(newExpiresOn, -item.noticeDays) },
    $push: {
      renewals: {
        previousExpiresOn: item.expiresOn,
        newExpiresOn,
        note,
        renewedAt: new Date(),
      },
    },
  });
}

export async function deleteItem(userId, id) {
  const { deletedCount } = await Item.deleteOne({ _id: id, userId });
  if (deletedCount === 0) throw notFound('This item does not exist. It may have been deleted.');
}

/**
 * Applies a change only if the item is still at the version the caller saw. The version is part
 * of the query, so MongoDB checks and writes in one atomic step and a double-submitted renewal or
 * a stale edit form cannot overwrite newer data.
 */
async function updateVersion(userId, id, version, change) {
  const item = await Item.findOneAndUpdate(
    { _id: id, userId, version },
    { ...change, $inc: { version: 1 } },
    { returnDocument: 'after', runValidators: true },
  );
  if (item) return item;

  await getItem(userId, id); // Throws a 404 if the item is gone altogether.
  throw staleVersion();
}

const staleVersion = () =>
  conflict('This item has changed since you opened it. Reload to see the latest version.');
