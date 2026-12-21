import { LoadErrorState } from '../../../components/load-error-state';
import { useState, useEffect } from 'react';
import { ToggleButtonGroup } from '@heroui/react/toggle-button-group';
import { ToggleButton } from '@heroui/react/toggle-button';
import { Button } from '@heroui/react/button';
import { useStore } from 'zustand';
import { Choice } from '../../../features/reservations/choice';
import { BookingDatePicker } from '../../../features/reservations/booking-date-picker';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { addDays, bookingLabels } from '../../../features/reservations/preview-data';
import {
  basisLabels,
  type Basis,
  csv,
  validFilters,
  type Filters,
} from '../../../../../../supabase/functions/_shared/demo/reports';
import { reportTables, ReportHint, ReportResultsSkeleton } from './reports-skeleton';
import { loadReport } from './load';
import page from '../staff-page.module.css';
import styles from '../settings/settings.module.css';
import layout from './reports.module.css';

type Rows = Record<string, string | number>[];
const metricGroups = [
  [
    'Overnight performance',
    ['Occupancy', 'Occupied nights', 'Sellable nights', 'Room revenue PHP', 'ADR PHP', 'RevPAR PHP'],
  ],
  [
    'Booking activity',
    [
      'Reservations',
      'Confirmed',
      'Website',
      'Staff',
      'Timed visits',
      'Average nights',
      'Average lead days',
      'Cancellations',
      'Cancellation rate',
      'No-shows',
    ],
  ],
  [
    'Confirmed booking totals',
    ['Booked PHP', 'Outstanding PHP', 'Overpayments PHP', 'Add-ons PHP', 'Discounts PHP', 'Promo redemptions'],
  ],
  ['Payments in range', ['Collected PHP', 'Refunded PHP', 'Net receipts PHP']],
] as const;
const currency = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function display(key: string, value: string | number) {
  return key.endsWith(' PHP') && value !== '' && Number.isFinite(Number(value))
    ? currency.format(Number(value))
    : value;
}
function download(name: string, data: Rows, filters: Filters) {
  const rows = data.map((row) => ({
    ...row,
    'Date basis': basisLabels[filters.basis ?? 'stay'],
    'From (Manila)': filters.from,
    'Through (Manila)': filters.to,
    'Space filter': filters.room || 'All',
    'Source filter': filters.source || 'All',
    'Status filter': filters.status || 'All',
  }));
  const url = URL.createObjectURL(new Blob(['\ufeff', csv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Table({ title, rows, filters }: { title: string; rows: Rows; filters: Filters }) {
  return (
    <section className={page.tile + ' ' + styles.policy}>
      <div className={styles.categoryHeader}>
        <h2>{title}</h2>
        <Button variant="outline" size="sm" isDisabled={!rows.length} onPress={() => download(title, rows, filters)}>
          Export CSV
        </Button>
      </div>
      {!rows.length ? (
        <p>No matching records</p>
      ) : (
        <div className="overflow-auto max-h-96">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="sticky top-0 bg-white">
              <tr>
                {Object.keys(rows[0]).map((k) => (
                  <th className="py-2 pr-6" key={k}>
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr className="border-t border-default" key={i}>
                  {Object.entries(row).map(([k, v]) => (
                    <td className="py-2 pr-6" key={k}>
                      {display(k, v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
export function Reports() {
  const { workspace } = useReservationPreview();
  const { rooms, startDate: today, version } = useStore(workspace);
  const month = today.slice(0, 8) + '01';
  const end = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 0)).toISOString().slice(0, 10);
  const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
  const periods = [
    [today, today, 'Today'],
    [monday, addDays(monday, 6), 'This week'],
    [month, end, 'This month'],
  ];
  const [f, set] = useState<Filters>({ basis: 'stay', from: month, to: end, room: '', source: '', status: '' });
  const selected = periods.find(([from, to]) => from === f.from && to === f.to);
  const basis = f.basis ?? 'stay';
  const exportFilters = { ...f, room: rooms.find((room) => room.id === f.room)?.name ?? f.room };
  const [result, show] = useState<Awaited<ReturnType<typeof loadReport>>>();
  const [retry, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    show(undefined);
    if (validFilters(f))
      loadReport(f)
        .then((v) => {
          if (live) show(v);
        })
        .catch(() => {
          if (live) show(null);
        });
    return () => {
      live = false;
    };
  }, [f, version, retry]);
  const filter = (key: 'room' | 'source' | 'status', label: string, options: Record<string, string>) => (
    <Choice
      label={label}
      value={f[key] || 'all'}
      set={(v) => set({ ...f, [key]: v === 'all' ? '' : v })}
      options={{ all: 'All', ...options }}
    />
  );
  return (
    <section className={page.page + ' ' + layout.reports}>
      <h1 className={page.title}>Reports</h1>
      <div>
        <ToggleButtonGroup
          aria-label="Report period"
          className={layout.presets}
          isDetached
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={selected ? [selected[2]] : []}
          onSelectionChange={(keys) => {
            const period = periods.find(([, , label]) => keys.has(label));
            if (period) set({ ...f, from: period[0], to: period[1] });
          }}
        >
          {periods.map(([, , label]) => (
            <ToggleButton key={label} id={label} className={layout.period}>
              {label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <div className={page.tile + ' ' + styles.policy + ' ' + layout.filterCard}>
          <div className={layout.filters}>
            <BookingDatePicker label="From" value={f.from} onChange={(from) => set({ ...f, from })} />
            <BookingDatePicker label="Through" value={f.to} onChange={(to) => set({ ...f, to })} />
            <Choice
              label="Date basis"
              value={basis}
              options={basisLabels}
              set={(value) => set({ ...f, basis: value as Basis })}
            />
            {filter('room', 'Space', Object.fromEntries(rooms.map((r) => [r.id, r.name])))}
            {filter('source', 'Source', { staff: 'Staff', website: 'Website' })}
            {filter('status', 'Status', bookingLabels)}
          </div>
          <ReportHint basis={basis} />
        </div>
      </div>
      {!validFilters(f) ? (
        <p>Choose up to 366 days.</p>
      ) : result === undefined ? (
        <ReportResultsSkeleton basis={basis} />
      ) : !result ? (
        <div role="alert">
          <LoadErrorState
            title="Couldn’t load reports"
            description="Try again with the same filters."
            onRetry={() => refresh(retry + 1)}
          />
        </div>
      ) : (
        <>
          <div className={page.tile + ' ' + styles.policy}>
            <div className={styles.categoryHeader}>
              <h2>Reservation overview</h2>
              <Button variant="outline" onPress={() => download('Overview', [result.metrics], exportFilters)}>
                Export CSV
              </Button>
            </div>
            {metricGroups.map(
              ([name, keys]) =>
                keys[0] in result.metrics && (
                  <div className={layout.metricGroup} key={name}>
                    <h3>{name}</h3>
                    <dl className={layout.metrics}>
                      {keys
                        .filter((k) => k in result.metrics)
                        .map((k) => (
                          <div key={k}>
                            <dt className={styles.hint}>{k}</dt>
                            <dd>{display(k, result.metrics[k])}</dd>
                          </div>
                        ))}
                    </dl>
                  </div>
                )
            )}
            {!!(result.missing || result.missingCancellation || result.unallocated) && (
              <div className={styles.hint}>
                {result.missing > 0 && (
                  <p>
                    {result.missing} bookings without creation dates are excluded from booking trends and lead time.
                  </p>
                )}
                {result.missingCancellation > 0 && (
                  <p>{result.missingCancellation} cancellations without dates are excluded.</p>
                )}
                {result.unallocated > 0 && (
                  <p>
                    {result.unallocated} confirmed stays lack nightly prices. Affected revenue metrics are unavailable.
                  </p>
                )}
              </div>
            )}
          </div>
          {reportTables(basis).map(({ key, title }) => (
            <Table key={key} title={title} rows={result[key]} filters={exportFilters} />
          ))}
        </>
      )}
    </section>
  );
}
