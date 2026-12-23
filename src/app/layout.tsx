import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  description:
    'Track supplier commitments, production, logistics and assembly readiness in one workspace.',
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
