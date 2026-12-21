import { notFound, redirect } from 'next/navigation';
import { requireStaffSession } from '../../../lib/require-staff-session';
import { LoadErrorState } from '../../../components/load-error-state';
import { control } from '../../continuity/action';
import page from '../staff-page.module.css';
import { Health } from './health';

export default async function SystemHealth({
  searchParams,
}: {
  searchParams: Promise<{ manifest?: string }>;
}) {
  if ((await searchParams).manifest === '1') redirect('/daily-list');
  const session = await requireStaffSession();
  if (session.role !== 'resort_admin') notFound();
  const data = await control({ action: 'health' }).catch(() => null);
  return (
    <section className={page.page} aria-labelledby="health-heading">
      {data ? (
        <Health initial={data} checkedAt={Date.now()} />
      ) : (
        <>
          <h1 className={page.title} id="health-heading">
            System health
          </h1>
          <LoadErrorState title="Couldn’t load system health" />
        </>
      )}
    </section>
  );
}
