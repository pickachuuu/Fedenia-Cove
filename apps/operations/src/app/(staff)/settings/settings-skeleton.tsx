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

export function SettingsSkeleton() {
  return (
    <div className={loading.body} role="status">
      <span className="sr-only">Loading resort settings</span>
      <div className={styles.settings} data-orientation="vertical" aria-hidden="true">
        <Skeleton className="h-16 w-full rounded-xl md:h-80" />
        <div className={styles.panel}>
          <div className={`${page.tile} ${styles.policy}`}>
            <h2>Booking defaults</h2>
            <Skeleton className="h-3 w-4/5 rounded" />
            <div className={styles.fields}><Field /><Field /><Field /></div>
            <Skeleton className="h-3 w-3/4 rounded" />
            <h2>Entire resort</h2>
            <Skeleton className="h-3 w-full rounded" />
            <div className={styles.fields}><Field /><Field /><Field /></div>
            <Skeleton className="h-9 w-32 justify-self-end rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
