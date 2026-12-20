export function FormError({ error, children }) {
  if (!error) return null;
  return (
    <div className="notice bad" role="alert">
      <p>{error.message}</p>
      {children}
    </div>
  );
}
