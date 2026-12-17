import { Card } from '@heroui/react/card';
import { StaffLink as Link } from './staff-route';
import type { ReactNode } from 'react';
import styles from './dashboard-layout.module.css';
import page from './staff-page.module.css';

export function StaffTile({ label, className = '', children, action }: {
  label: string;
  className?: string;
  children: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <Card className={`${page.tile} ${styles.panel} ${className}`}>
      <div className={styles.header}>
        <h2>{label}</h2>
        {action && <Link className={styles.action} href={action.href}>{action.label}</Link>}
      </div>
      {children}
    </Card>
  );
}
