import { z } from 'zod';
import { fromIsoDate } from '../lib/dates.js';
import { hostnameSchema } from '../lib/hostname.js';
import { ENVIRONMENTS, ITEM_TYPES } from './item.model.js';
import { STATUSES } from './status.js';

const isoDate = z.iso.date('Enter a valid date.').transform(fromIsoDate);

const version = z
  .int('Send the version of the item you are changing.')
  .min(0, 'Send the version of the item you are changing.');

const itemFields = z.object({
  name: z.string('Enter a name.').trim().min(1, 'Enter a name.').max(120),
  type: z.enum(ITEM_TYPES, 'Choose a type.'),
  environment: z.enum(ENVIRONMENTS, 'Choose an environment.'),
  hostname: z.literal('').or(hostnameSchema).default(''),
  owner: z.string().trim().max(80).default(''),
  notes: z.string().trim().max(1000).default(''),
  expiresOn: isoDate,
  noticeDays: z
    .int('Enter a whole number of days.')
    .min(0, 'Enter 0 or more days.')
    .max(365, 'Enter at most 365 days.'),
});

export const createItemSchema = itemFields;
export const updateItemSchema = itemFields.extend({ version });

export const renewItemSchema = z.object({
  version,
  newExpiresOn: isoDate,
  note: z.string().trim().max(300).default(''),
});

const optionalFilter = (values) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.enum(values).optional());

export const listItemsSchema = z.object({
  status: optionalFilter(STATUSES),
  type: optionalFilter(ITEM_TYPES),
  environment: optionalFilter(ENVIRONMENTS),
  q: z.string().trim().max(100).default(''),
  sort: z.enum(['expiry', 'name']).default('expiry'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
