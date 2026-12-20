import { useId } from 'react';

/**
 * A labelled control with its hint and server-side error wired up for assistive technology.
 * Renders an input unless `as` says otherwise; `error` is the ApiError of the whole form.
 */
export function Field({ label, name, hint, error, as: Control = 'input', children, ...props }) {
  const id = useId();
  const message = error?.fields?.[name];
  const described = [hint && `${id}-hint`, message && `${id}-error`].filter(Boolean).join(' ');

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <Control
        id={id}
        name={name}
        aria-invalid={message ? true : undefined}
        aria-describedby={described || undefined}
        {...props}
      >
        {children}
      </Control>
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {message && (
        <p className="field-error" id={`${id}-error`}>
          {message}
        </p>
      )}
    </div>
  );
}
