import type { ComponentProps, ReactNode } from 'react';
import { StaffIcon } from './staff-icon';
import styles from './staff-metrics.module.css';

export function StaffMetrics({ label, children, className = '' }: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${styles.metrics} ${className}`} aria-label={label}>
      {children}
    </section>
  );
}

export function Metric({ label, icon, value, detail }: {
  label: string; icon: ComponentProps<typeof StaffIcon>['name']; value: number; detail?: string;
}) {
  return (
    <div className={styles.metric}>
      <h2>
        <StaffIcon name={icon} />
        {label}
      </h2>
      <strong>{value}</strong>
      {detail && <span>{detail}</span>}
    </div>
  );
}
