export function Feedback({ error, message }: { error: string; message: string }) {
  return (
    <>
      {error && (
        <p className="portal-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="portal-success" role="status">
          {message}
        </p>
      )}
    </>
  );
}
