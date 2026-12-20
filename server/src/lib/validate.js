import { badRequest } from './httpError.js';

/** Parses untrusted input, turning schema failures into a 400 with one message per field. */
export function validate(schema, input) {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;

  const fields = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.');
    if (key) fields[key] ??= issue.message;
  }
  throw badRequest('Some fields need attention.', fields);
}
