import { Button } from '@heroui/react/button';
import { Chip } from '@heroui/react/chip';
import { Table } from '@heroui/react/table';
import { useStore } from 'zustand';
import {
  formatDate,
  formatMoney,
  promotionUses,
  type Promotion,
} from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import table from '../staff-table.module.css';
import styles from './settings.module.css';

function statusOf(p: Promotion, today: string, used: number) {
  if (!p.enabled) return 'Disabled';
  if (today > p.to || today > p.last) return 'Expired';
  if (today < p.from) return 'Scheduled';
  if (used >= p.limit) return 'Limit reached';
  return 'Active';
}

export function PromotionsTable({
  promotions,
  today,
  busy,
  edit,
  toggle,
}: {
  promotions: Promotion[];
  today: string;
  busy: boolean;
  edit(promotion: Promotion): void;
  toggle(promotion: Promotion): void;
}) {
  const { workspace } = useReservationPreview();
  const reservations = useStore(workspace, (state) => state.reservations);
  if (!promotions.length)
    return (
      <div className={styles.emptyPromotions}>
        <strong>No promotions yet</strong>
        <p className={styles.hint}>Create a code to offer a percentage or fixed discount on eligible stays.</p>
      </div>
    );

  return (
    <Table variant="secondary" className={table.table}>
      <Table.ScrollContainer className={table.scroll}>
        <Table.Content aria-label="Promotions" className={table.content + ' ' + styles.promotions}>
          <Table.Header>
            <Table.Column isRowHeader className={table.column}>
              Code &amp; discount
            </Table.Column>
            <Table.Column className={table.column}>Booking dates</Table.Column>
            <Table.Column className={table.column}>Stay dates</Table.Column>
            <Table.Column className={table.column}>Uses</Table.Column>
            <Table.Column className={table.column}>Status</Table.Column>
            <Table.Column className={table.column}>Actions</Table.Column>
          </Table.Header>
          <Table.Body>
            {promotions.map((p) => {
              const used = promotionUses(reservations, p.code);
              const status = statusOf(p, today, used);
              return (
                <Table.Row key={p.code} id={p.code} className={table.row}>
                  <Table.Cell className={table.cell}>
                    <strong className={table.primary}>{p.code}</strong>
                    {p.percent ? p.amount + '%' : formatMoney(p.amount)} off
                  </Table.Cell>
                  <Table.Cell className={table.cell}>
                    <span className={styles.compactLabel}>Booking dates</span>
                    <time dateTime={p.from}>{formatDate(p.from)}</time> – <time dateTime={p.to}>{formatDate(p.to)}</time>
                  </Table.Cell>
                  <Table.Cell className={table.cell}>
                    <span className={styles.compactLabel}>Stay dates</span>
                    <time dateTime={p.first}>{formatDate(p.first)}</time> – <time dateTime={p.last}>{formatDate(p.last)}</time>
                  </Table.Cell>
                  <Table.Cell className={table.cell}>
                    <span className={styles.compactLabel}>Uses</span>
                    {used} / {p.limit}
                  </Table.Cell>
                  <Table.Cell className={table.cell}>
                    <Chip
                      size="sm"
                      variant="soft"
                      color={status === 'Active' ? 'success' : status === 'Scheduled' ? 'accent' : 'default'}
                    >
                      <Chip.Label>{status}</Chip.Label>
                    </Chip>
                  </Table.Cell>
                  <Table.Cell className={table.cell}>
                    <div className={styles.promotionActions}>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-haspopup="dialog"
                        isDisabled={busy}
                        onPress={() => edit(p)}
                      >
                        Edit
                      </Button>
                      <Button size="sm" variant="outline" isDisabled={busy} onPress={() => toggle(p)}>
                        {p.enabled ? 'Disable' : 'Enable'}
                      </Button>
                    </div>
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}
