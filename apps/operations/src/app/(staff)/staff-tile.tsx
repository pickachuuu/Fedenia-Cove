import { Card } from '@heroui/react/card';
import styles from './staff-page.module.css';

export function StaffTile({ label, className = '', compact = false }: {
  label: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <Card className={`${styles.tile} ${className}`} data-compact={compact || undefined}>
      <h2>{label}</h2>
    </Card>
  );
}
