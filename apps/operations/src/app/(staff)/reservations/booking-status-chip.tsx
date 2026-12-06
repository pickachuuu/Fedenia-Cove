import { Chip } from '@heroui/react/chip';
import { bookingLabels, type BookingStatus } from '../../../features/reservations/preview-data';
import styles from './reservations-layout.module.css';

export function BookingStatusChip({ status }: { status: BookingStatus }) {
  return (
    <Chip size="sm" variant="soft" className={styles.status} data-status={status}>
      <span className={styles.statusMarker} aria-hidden="true" />
      <Chip.Label className={styles.statusLabel}>{bookingLabels[status]}</Chip.Label>
    </Chip>
  );
}
