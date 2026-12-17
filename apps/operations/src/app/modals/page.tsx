import { notFound } from 'next/navigation';
import { examples } from './catalog';
import { Gallery, Thumbnail } from './gallery';

export const metadata = { title: 'Modal gallery', robots: { index: false } };

export default async function ModalsPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const { preview } = await searchParams;
  if (!preview) return <Gallery />;
  const example = examples.find(([id]) => id === preview);
  if (!example) notFound();
  return <Thumbnail id={example[0]} />;
}
