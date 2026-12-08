import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Modal } from '@heroui/react/modal';
import Image from 'next/image';
import { useLayoutEffect, useRef, useState } from 'react';
import { reservationHistory, type HistoryEntry } from '../../../features/reservations/activity-data';
import { formatMoney, type Reservation } from '../../../features/reservations/preview-data';
import dialogStyles from '../../../features/reservations/reservation-dialog.module.css';
import { staffRoleLabels } from '../../../features/team/types';
import layout from '../staff-page.module.css';
import receipt from './offline-deposits-empty.webp';
import styles from './reservations-layout.module.css';

const activityDateFormatter = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Manila',
});
const previewDateFormatter = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium',
  timeZone: 'Asia/Manila',
});

function actorLabel(actor: string) {
  return actor === 'resort_admin' || actor === 'reservations_staff' ? staffRoleLabels[actor] : actor;
}

function ActivityList({ history, detailRows }: { history: HistoryEntry[]; detailRows?: boolean[] }) {
  return (
    <ol className={detailRows ? `${styles.activityList} ${styles.activityPreview}` : styles.activityList}
      role="list" aria-label={detailRows ? 'Recent activity' : 'Reservation activity'}>
      {history.map(({ key, at, actor, message, deposit, changes }, index) => {
        const expanded = detailRows?.[index] ?? true;
        const dateFormatter = expanded ? activityDateFormatter : previewDateFormatter;
        return (
          <li key={key} className={styles.activityEntry} data-compact={!expanded || undefined}>
            <div className={styles.activityTitle}>
              <p>{message}</p>
              {deposit ? <span className={styles.activityAmount}>{formatMoney(deposit.amount)}</span> : null}
            </div>
            <div className={styles.activityMeta}>
              <time dateTime={at}>{dateFormatter.format(new Date(at))}</time>
              {expanded && actor ? <span>· {actorLabel(actor)}</span> : null}
            </div>
            {expanded && deposit ? <p className={styles.activityMeta}>Reference {deposit.paymentReference}</p> : null}
            {expanded && changes?.length ? (
              <dl className={styles.activityChanges}>
                {changes.map(({ label, previous, value }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {previous !== undefined ? (
                        <>
                          <span className={styles.activityPrevious}>{previous}</span>
                          <span aria-hidden="true"> → </span><span className="sr-only"> to </span>
                        </>
                      ) : null}
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function ActivityPreview({ history }: { history: HistoryEntry[] }) {
  const content = useRef<HTMLDivElement>(null);
  const compactMeasure = useRef<HTMLDivElement>(null);
  const detailedMeasure = useRef<HTMLDivElement>(null);
  const [measurementCount, setMeasurementCount] = useState(3);
  const [detailRows, setDetailRows] = useState(() => history.slice(0, 3).map(() => false));
  const candidates = history.slice(0, measurementCount);

  useLayoutEffect(() => {
    const body = content.current;
    const compact = compactMeasure.current?.querySelector('ol');
    const detailed = detailedMeasure.current?.querySelector('ol');
    if (!body || !compact || !detailed) return;

    const fitRows = () => {
      const compactRows = Array.from(compact.children);
      const next: boolean[] = [];

      if (getComputedStyle(body).getPropertyValue('--reservations-stacked').trim() === '1') {
        setMeasurementCount(3);
        next.push(...compactRows.slice(0, 3).map(() => false));
      } else {
        const listStyle = getComputedStyle(compact);
        const gap = Number.parseFloat(listStyle.rowGap) || 0;
        const rowLineHeight = Number.parseFloat(listStyle.lineHeight) || 16;
        setMeasurementCount(Math.min(history.length, Math.max(3, Math.ceil(body.clientHeight / rowLineHeight))));
        const heights = compactRows.map((row) => row.getBoundingClientRect().height);
        let remaining = body.clientHeight;

        for (const [index, height] of heights.entries()) {
          const spacing = index ? gap : 0;
          if (height + spacing > remaining) break;

          // Keep room for the second newest entry when both can fit as compact rows.
          const second = heights[1];
          const reservedSpace = index === 0 && second !== undefined && height + gap + second <= remaining ? gap + second : 0;
          const detailedHeight = detailed.children[index].getBoundingClientRect().height;
          const showDetails = detailedHeight + spacing + reservedSpace <= remaining;
          next.push(showDetails);
          remaining -= (showDetails ? detailedHeight : height) + spacing;
        }
      }

      if (!next.length) next.push(false);
      setDetailRows((current) => current.length === next.length && current.every((row, index) => row === next[index]) ? current : next);
    };

    fitRows();
    const observer = new ResizeObserver(fitRows);
    observer.observe(body);
    observer.observe(compact);
    observer.observe(detailed);
    return () => observer.disconnect();
  }, [history, measurementCount]);

  return (
    <Card.Content ref={content} className={styles.activityPreviewBody}>
      <ActivityList history={history.slice(0, detailRows.length)} detailRows={detailRows} />
      <div ref={compactMeasure} className={styles.activityMeasure} aria-hidden="true">
        <ActivityList history={candidates} detailRows={candidates.map(() => false)} />
      </div>
      <div ref={detailedMeasure} className={styles.activityMeasure} aria-hidden="true">
        <ActivityList history={candidates} detailRows={candidates.map(() => true)} />
      </div>
    </Card.Content>
  );
}

export function ReservationActivity({ reservation }: { reservation?: Reservation }) {
  const [isHistoryOpen, setHistoryOpen] = useState(false);
  const history = reservation ? reservationHistory(reservation) : [];

  return (
    <Card className={`${layout.tile} ${styles.raisedCard} ${styles.activityCard}`} data-populated={history.length > 0 || undefined}
      role="region" aria-labelledby="activity-history-heading">
      <span className={layout.panelSurface} aria-hidden="true" />
      <Card.Header className={styles.detailsHeader}>
        <h2 id="activity-history-heading">Activity history</h2>
        {history.length ? (
          <Button size="sm" variant="ghost" className={styles.secondaryCardAction}
            onPress={() => setHistoryOpen(true)} aria-haspopup="dialog">
            View history
          </Button>
        ) : null}
      </Card.Header>
      {history.length ? (
        <ActivityPreview history={history} />
      ) : (
        <Card.Content className={styles.cardEmpty}>
          <Image src={receipt} alt="" className={styles.activityArt} unoptimized />
          <Card.Description>
            {reservation ? 'No activity recorded yet.' : 'Select a reservation to view its activity.'}
          </Card.Description>
        </Card.Content>
      )}
      {isHistoryOpen && reservation ? (
        <Modal.Backdrop isOpen onOpenChange={setHistoryOpen}>
          <Modal.Container size="lg" scroll="inside">
            <Modal.Dialog className={`${dialogStyles.dialog} ${styles.activityDialog}`} aria-describedby="activity-history-booking">
              <Modal.Header className={dialogStyles.header}>
                <Modal.Heading>Activity history</Modal.Heading>
                <p id="activity-history-booking" className="text-sm text-muted">
                  {reservation.guest.name} · {reservation.reference}
                </p>
              </Modal.Header>
              <Modal.Body className={styles.activityDialogBody} tabIndex={0} aria-label="Activity timeline">
                <ActivityList history={history} />
              </Modal.Body>
              <Modal.Footer>
                <Button variant="secondary" onPress={() => setHistoryOpen(false)}>Done</Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      ) : null}
    </Card>
  );
}
