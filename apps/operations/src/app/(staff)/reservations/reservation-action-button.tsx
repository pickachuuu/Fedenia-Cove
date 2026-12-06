import { Button } from '@heroui/react/button';
import type { StayAction } from '../../../features/reservations/preview-data';
import styles from './reservations-layout.module.css';

type Action = StayAction | 'deposit' | 'payment';

const labels: Record<Action, string> = {
  'check-in': 'Check in',
  'check-out': 'Check out',
  deposit: 'Record deposit',
  payment: 'Record payment',
};

const receipt = 'M5 3l2 1.5L9.5 3 12 4.5 14.5 3 17 4.5 19 3v18l-2-1.5-2.5 1.5-2.5-1.5L9.5 21 7 19.5 5 21V3Zm4 6h6m-6 4h6m-6 4h3';
const icons: Record<Action, string> = {
  'check-in': 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M3 12h12m-5-5 5 5-5 5',
  'check-out': 'M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4m1-9h11m-5-5 5 5-5 5',
  deposit: receipt,
  payment: receipt,
};

export function ReservationActionButton({ action, guestName, primary, compact, onPress }: {
  action: Action;
  guestName?: string;
  primary?: boolean;
  compact?: boolean;
  onPress(): void;
}) {
  const label = labels[action];
  const visibleLabel = compact && action === 'payment' ? 'Payment' : compact && action === 'deposit' ? 'Deposit' : label;
  const emphasized = primary ?? (action === 'check-in' || action === 'check-out');

  return (
    <Button size="sm" variant={emphasized ? 'primary' : 'outline'} className={styles.reservationActionButton}
      aria-haspopup="dialog" aria-label={guestName ? `${label} for ${guestName}` : visibleLabel !== label ? label : undefined} onPress={onPress}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d={icons[action]} />
      </svg>
      {visibleLabel}
    </Button>
  );
}
