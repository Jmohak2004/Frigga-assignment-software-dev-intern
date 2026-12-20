import mongoose from 'mongoose';
import { daysBetween, toIsoDate, today } from '../lib/dates.js';
import { statusOf } from './status.js';

export const ITEM_TYPES = ['certificate', 'domain', 'secret', 'licence', 'other'];
export const ENVIRONMENTS = ['production', 'staging', 'development'];

const renewalSchema = new mongoose.Schema({
  previousExpiresOn: { type: Date, required: true },
  newExpiresOn: { type: Date, required: true },
  note: { type: String, default: '' },
  renewedAt: { type: Date, required: true },
});

const itemSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true },
    type: { type: String, enum: ITEM_TYPES, required: true },
    environment: { type: String, enum: ENVIRONMENTS, required: true },
    hostname: { type: String, default: '' },
    owner: { type: String, default: '' },
    notes: { type: String, default: '' },
    expiresOn: { type: Date, required: true },
    noticeDays: { type: Number, required: true },
    // expiresOn minus noticeDays. Stored so that "due" can be queried without computing per row.
    renewBy: { type: Date, required: true },
    renewals: [renewalSchema],
  },
  { timestamps: true, versionKey: 'version' },
);

itemSchema.index({ userId: 1, expiresOn: 1 });

itemSchema.methods.toPublic = function toPublic() {
  const now = today();
  return {
    id: this.id,
    version: this.version,
    name: this.name,
    type: this.type,
    environment: this.environment,
    hostname: this.hostname,
    owner: this.owner,
    notes: this.notes,
    expiresOn: toIsoDate(this.expiresOn),
    noticeDays: this.noticeDays,
    renewBy: toIsoDate(this.renewBy),
    daysLeft: daysBetween(now, this.expiresOn),
    status: statusOf(this, now),
  };
};

itemSchema.methods.toPublicWithHistory = function toPublicWithHistory() {
  const newestFirst = [...this.renewals].reverse();
  return {
    ...this.toPublic(),
    renewals: newestFirst.map((renewal) => ({
      id: renewal.id,
      previousExpiresOn: toIsoDate(renewal.previousExpiresOn),
      newExpiresOn: toIsoDate(renewal.newExpiresOn),
      note: renewal.note,
      renewedAt: renewal.renewedAt.toISOString(),
    })),
  };
};

export const Item = mongoose.model('Item', itemSchema);
