import { Skeleton } from '@heroui/react/skeleton';
import loading from '../loading.module.css';
import page from '../staff-page.module.css';
import styles from './settings.module.css';

function Field() {
  return (
    <div>
      <Skeleton className="mb-2 h-4 w-1/2 rounded" />
      <Skeleton className="h-10 w-full rounded-lg" />
    </div>
  );
}

function FieldPair() {
  return <div className={styles.pair}><Field /><Field /></div>;
}

export function SettingsSkeleton() {
  return (
    <div className={loading.body} role="status">
      <span className="sr-only">Loading resort settings</span>
      <div className={styles.settingsGrid} aria-hidden="true">
        <div className={`${page.tile} ${styles.policy}`}>
          <div>
            <h2>Booking defaults</h2>
            <Skeleton className="mt-1 h-3 w-4/5 rounded" />
          </div>
          <FieldPair />
          <Field />
          <Skeleton className="h-3 w-full rounded" />
          <h2>Entire resort</h2>
          <Skeleton className="h-3 w-4/5 rounded" />
          <Field />
          <Skeleton className="h-3 w-full rounded" />
          <FieldPair />
          <FieldPair />
          <Skeleton className="h-9 w-32 rounded-full" />
        </div>
        <div className={`${page.tile} ${styles.policy}`}>
          <div className={styles.categoryHeader}>
            <h2>Space categories</h2>
            <Skeleton className="h-8 w-32 rounded-full" />
          </div>
          <div>
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className={styles.row}>
                <div>
                  <Skeleton className="mb-2 h-4 w-1/3 rounded" />
                  <Skeleton className="h-3 w-1/2 rounded" />
                </div>
                <Skeleton className="h-3 w-14 rounded" />
                <Skeleton className="size-8 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
