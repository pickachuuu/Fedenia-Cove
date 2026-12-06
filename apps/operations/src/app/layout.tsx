import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './styles.css';

export const metadata: Metadata = {
  title: {
    default: 'Fedenia Cove Operations',
    template: '%s · Fedenia Cove Operations',
  },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-PH" className="light" data-theme="light">
      <body>{children}</body>
    </html>
  );
}
