import type { Basis } from '../../../../../../supabase/functions/_shared/demo/reports';
import { Skeleton } from '@heroui/react/skeleton';
import loading from '../loading.module.css';
import page from '../staff-page.module.css';
import styles from '../settings/settings.module.css';
import layout from './reports.module.css';

const panel = [page.tile, styles.policy, loading.body].join(' ');

export function ReportsSkeleton() {
  return (
    <section className={page.page + ' ' + layout.reports}>
      <h1 className={page.title}>Reports</h1>
      <div aria-hidden="true">
        <div className={layout.presets}>
          {['Today', 'This week', 'This month'].map((label) => (
            <span key={label} className={layout.period}>
              {label}
            </span>
          ))}
        </div>
        <div className={panel + ' ' + layout.filterCard}>
          <div className={layout.filters}>
            {['From', 'Through', 'Date basis', 'Space', 'Source', 'Status'].map((label, index) => (
              <div key={label}>
                <div className="mb-1 font-medium">{label}</div>
                <Skeleton className={index < 2 ? 'h-9 w-full rounded-lg' : 'h-11 md:h-9 w-full rounded-lg'} />
              </div>
            ))}
          </div>
          <ReportHint />
        </div>
      </div>
      <ReportResultsSkeleton />
    </section>
  );
}

const guidance: Record<Basis, string> = {
  stay: 'Includes overlapping nights and visits starting in range. Occupancy uses confirmed nights and current capacity less closures. Historical capacity is estimated.',
  arrival: 'Includes reservations arriving in range, even if they were booked or paid earlier.',
  created: 'Includes reservations first booked in range, regardless of arrival date.',
  payment:
    'Includes bookings with a collection or manual refund recorded in range. Use Payment transactions to reconcile cash.',
  cancelled: 'Includes reservations cancelled in range, regardless of arrival date.',
};

export function ReportHint({ basis = 'stay' }: { basis?: Basis }) {
  return (
    <details className={layout.notes}>
      <summary>How dates and totals work</summary>
      <p>
        All dates use Manila time. {guidance[basis]} Booking totals cover full confirmed reservations, including other
        spaces on the booking. Receipts include only transactions in range for matching bookings.
        The cancellation rate excludes expired holds and is hidden when filtering by status or cancellation date.
      </p>
      {basis === 'stay' && (
        <p>
          Room revenue excludes discounts, extras and timed visits. ADR is revenue per occupied room night. RevPAR is
          revenue per sellable room night.
        </p>
      )}
    </details>
  );
}

const tables = {
  occupancy: 'Daily occupancy',
  performance: 'Accommodation performance',
  daily: 'Bookings by creation date',
  transactions: 'Payment transactions',
  cancellations: 'Cancellations',
  records: 'Reservation records',
};
export function reportTables(basis: Basis) {
  const order: (keyof typeof tables)[] = ['daily', 'transactions', 'cancellations', 'records'];
  if (basis === 'stay') order.unshift('occupancy', 'performance');
  const first = basis === 'payment' ? 'transactions' : basis === 'cancelled' ? 'cancellations' : undefined;
  if (first) order.unshift(...order.splice(order.indexOf(first), 1));
  return order.map((key) => ({ key, title: tables[key] }));
}

export function ReportResultsSkeleton({ basis = 'stay' }: { basis?: Basis }) {
  return (
    <>
      <span className="sr-only" role="status">
        Loading report
      </span>
      <div className={panel} aria-hidden="true">
        <div className={styles.categoryHeader}>
          <h2>Reservation overview</h2>
          <Skeleton className="h-11 md:h-8 w-26 rounded-full" />
        </div>
        {(basis === 'stay' ? [6, 10, 6, 3] : [10, 6, 3]).map((count, index) => (
          <div className={layout.metricGroup} key={index}>
            <Skeleton className="h-5 w-36 rounded" />
            <div className={layout.metrics}>
              {Array.from({ length: count }, (_, i) => (
                <div key={i} className="flex h-12 flex-col justify-center gap-2">
                  <Skeleton className="h-3 max-w-full rounded" style={{ width: [72, 100, 86, 112, 64][i % 5] }} />
                  <Skeleton className="h-5 w-14 rounded" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {reportTables(basis).map(({ title }) => (
        <div key={title} className={panel} aria-hidden="true">
          <div className={styles.categoryHeader}>
            <h2>{title}</h2>
            <Skeleton className="h-11 md:h-8 w-24 rounded-full" />
          </div>
          <div className="divide-y divide-default">
            {Array.from({ length: 4 }, (_, row) => (
              <div key={row} className="flex h-9 items-center gap-4">
                {Array.from({ length: 5 }, (_, col) => (
                  <div key={col} className="min-w-0 flex-1">
                    <Skeleton
                      className={row === 0 || col === 0 ? 'h-3 w-4/5 max-w-24 rounded' : 'h-3 w-1/2 max-w-12 rounded'}
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
