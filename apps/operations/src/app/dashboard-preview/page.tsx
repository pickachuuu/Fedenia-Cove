import { notFound } from 'next/navigation';
import { DashboardPreview } from './preview';

export const metadata = { title: 'Dashboard preview' };

export default async function Page({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <DashboardPreview empty={(await searchParams).state === 'empty'} />;
}
