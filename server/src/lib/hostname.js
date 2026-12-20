import { z } from 'zod';

const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const HOSTNAME = new RegExp(`^(?:${LABEL}\\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$`);

/** A public DNS name such as api.example.com. IP addresses and single labels do not match. */
export const hostnameSchema = z
  .string('Enter a hostname.')
  .trim()
  .toLowerCase()
  .max(253)
  .regex(HOSTNAME, 'Enter a hostname such as api.example.com, without https:// or a path.');
