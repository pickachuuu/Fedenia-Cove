import { PhotoButton } from '../../../features/space-photos/space-photos';
import { Card } from '@heroui/react/card';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import register from '../reservations/booking-register.module.css';
import { EmptyState } from '../../../components/empty-state';
import { Button } from '@heroui/react/button';
import { Chip } from '@heroui/react/chip';
import { Table } from '@heroui/react/table';
import { formatMoney, type Addon } from '../../../features/reservations/preview-data';
import page from '../staff-page.module.css';
import table from '../staff-table.module.css';
import styles from './activities.module.css';

export function ActivitiesTable({
  items,
  rooms,
  busy,
  add,
  edit,
  toggle,
}: {
  items: Addon[];
  rooms: readonly { id: string; name: string }[];
  busy: boolean;
  add(): void;
  edit(item: Addon): void;
  toggle(item: Addon): void;
}) {
  const { enabled } = useReservationPreview();
  const addButton = (
    <Button aria-haspopup="dialog" isDisabled={busy} onPress={add}>
      <svg
        aria-hidden="true"
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Zm12 0v2m0 4v2m0 4v2M7 12h5m-2.5-2.5v5" />
      </svg>
      Add activity
    </Button>
  );
  const title = (
    <h1 className={page.title} id="activities-heading">
      Activities
    </h1>
  );

  if (!items.length)
    return (
      <>
        {title}
        <Card className={page.tile + ' ' + styles.emptyCard} role="region" aria-labelledby="activity-catalog">
          <Card.Header className={register.header}>
            <h2 id="activity-catalog">Activity catalog</h2>
            {enabled && <span className={register.sampleLabel}>Sample activities</span>}
          </Card.Header>
          <div className={register.viewPanel}>
            <EmptyState
              scene="activities"
              title="No activities yet"
              description="Add an activity to set its price and choose which spaces can offer it."
            >
              {addButton}
            </EmptyState>
          </div>
        </Card>
      </>
    );

  return (
    <>
      <header className={styles.heading}>
        {title}
        {addButton}
      </header>
      <div className={styles.catalog} role="region" aria-label="Activity catalog">
        <Table variant="secondary" className={table.table}>
          <Table.ScrollContainer className={table.scroll}>
            <Table.Content aria-label="Activities" className={table.content + ' ' + styles.list}>
              <Table.Header>
                <Table.Column isRowHeader className={table.column}>
                  Activity
                </Table.Column>
                <Table.Column className={table.column}>Price</Table.Column>
                <Table.Column className={table.column}>Booking limit</Table.Column>
                <Table.Column className={table.column}>Eligible spaces</Table.Column>
                <Table.Column className={table.column}>Status</Table.Column>
                <Table.Column className={table.column}>Actions</Table.Column>
              </Table.Header>
              <Table.Body>
                {items.map((item) => (
                  <Table.Row key={item.id} id={item.id} className={table.row}>
                    <Table.Cell className={table.cell}>
                      <div className={styles.identity}>
                        {item.photoId && <PhotoButton print label={item.name + ' photo'}
                          photo={{ id: item.photoId, key: item.photoId }} />}
                        <div>
                          <strong className={table.primary}>{item.name}</strong>
                          {item.description && <span className={table.secondary + ' ' + styles.description}>{item.description}</span>}
                        </div>
                      </div>
                    </Table.Cell>
                    <Table.Cell className={table.cell}>
                      <span className={styles.label}>Price</span>
                      {formatMoney(item.amount)}{' '}
                      <span className={table.secondary}>per {item.basis.replace('-', ' per ')}</span>
                    </Table.Cell>
                    <Table.Cell className={table.cell}>
                      <span className={styles.label}>Booking limit</span>
                      {item.limit}
                    </Table.Cell>
                    <Table.Cell className={table.cell}>
                      <span className={styles.label}>Eligible spaces</span>
                      {item.rooms.length
                        ? rooms
                            .filter((r) => item.rooms.includes(r.id))
                            .map((r) => r.name)
                            .join(', ') || 'Unavailable'
                        : 'All spaces'}
                    </Table.Cell>
                    <Table.Cell className={table.cell}>
                      <Chip size="sm" variant="soft" color={item.enabled ? 'success' : 'default'}>
                        <Chip.Label>{item.enabled ? 'Active' : 'Disabled'}</Chip.Label>
                      </Chip>
                    </Table.Cell>
                    <Table.Cell className={table.cell}>
                      <div className={styles.actions}>
                        <Button
                          size="sm"
                          variant="outline"
                          aria-haspopup="dialog"
                          isDisabled={busy}
                          onPress={() => edit(item)}
                        >
                          Edit
                        </Button>
                        <Button size="sm" variant="outline" isDisabled={busy} onPress={() => toggle(item)}>
                          {item.enabled ? 'Disable' : 'Enable'}
                        </Button>
                      </div>
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
        </Table>
        <p className={styles.note}>Check availability manually. Booking limits apply to each reservation.</p>
      </div>
    </>
  );
}
