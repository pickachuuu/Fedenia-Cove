import { Skeleton } from '@heroui/react/skeleton';
import { Card } from '@heroui/react/card';
import page from '../staff-page.module.css';

export default function HealthLoading() {
  return (
    <section className={page.page} aria-busy="true" aria-label="Loading system health">
      <div>
        <h1 className={page.title}>System health</h1>
        <Skeleton className="mt-2 h-3 w-48 rounded" />
      </div>
      <div className={page.grid + ' content-start'}>
        <div className="grid gap-4 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Card className={page.tile} key={index}>
              <Skeleton className="h-4 w-32 rounded" />
              <Skeleton className="h-3 w-2/3 rounded" />
              <Skeleton className="mt-8 h-8 w-36 rounded-full" />
            </Card>
          ))}
        </div>
        <Card className={page.tile}>
          <Skeleton className="h-8 w-full rounded" />
          <Skeleton className="mx-auto my-12 h-28 w-40 rounded" />
        </Card>
      </div>
    </section>
  );
}
