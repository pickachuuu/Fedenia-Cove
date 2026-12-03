import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { QueryProvider } from './query-provider';
import './styles.css';

export const metadata: Metadata = {
  title: 'Fedenia Cove Reservations',
  description: 'Direct reservations for Fedenia Cove in Minglanilla.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
