import Link from 'next/link';
export function AdminFallback() {
  return (
    <section>
      <h1>Page unavailable</h1>
      <Link className="button" href="/dashboard/">
        Return to Control Tower
      </Link>
    </section>
  );
}
