'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Chip } from '@heroui/react/chip';
import { Table } from '@heroui/react/table';
import { Tabs } from '@heroui/react/tabs';
import { toast } from '@heroui/react/toast';
import { EmptyState } from '../../../components/empty-state';
import { control } from '../../continuity/action';
import { StaffIcon } from '../staff-icon';
import { StaffTile } from '../staff-tile';
import { StaffTableFooter } from '../staff-table-footer';
import { useMobile } from '../use-mobile';
import page from '../staff-page.module.css';
import table from '../staff-table.module.css';
import list from '../mobile-records.module.css';
import { HealthDialog, type Task } from './dialogs';
import type { EventData, HealthData } from './types';

const clock = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
function local(value: string | number) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? clock.format(date) : 'Unknown time';
}
const labels: Record<string, string> = {
  manifest: 'Daily list generated',
  incident: 'Incident',
  cancel: 'Maintenance cleared',
  schedule: 'Maintenance scheduled',
  backup: 'Backup check',
  mailReview: 'Provider check',
  retry: 'Email retry queued',
  resolve: 'Save reviewed',
};
const summary = (e: EventData) =>
  e.impact ??
  e.note ??
  (e.start && e.end
    ? local(e.start) + ' – ' + local(e.end)
    : e.action === 'manifest'
      ? e.rows + ' entries'
      : '');
function fields(e: EventData) {
  return {
    Stage: e.phase,
    Status: e.state,
    Impact: e.impact,
    Response: e.step,
    Cause: e.cause,
    Prevention: e.prevention,
    Result: e.verified === undefined ? e.result : e.verified ? 'Verified' : 'Failed',
    Notes: e.note,
    Starts: e.start && local(e.start),
    Ends: e.end && local(e.end),
    'List date': e.day,
    Entries: e.rows?.toString(),
    'Record ID': e.id,
    'Original staff ID': e.actor,
  };
}

type Row = { id: string; title: string; time: string; description: string; actions: ReactNode };
function Records({ rows, label, children }: { rows: Row[]; label: string; children: ReactNode }) {
  const mobile = useMobile();
  const [position, setPosition] = useState(1);
  if (!rows.length) return children;
  const size = 8;
  const current = Math.min(position, Math.ceil(rows.length / size));
  const visible = rows.slice((current - 1) * size, current * size);
  const footer = rows.length > size && (
    <StaffTableFooter
      ariaLabel={label + ' pages'}
      label="record"
      total={rows.length}
      page={current}
      pageSize={size}
      onPageChange={setPosition}
    />
  );
  if (mobile)
    return (
      <>
        <ul className={list.rows} aria-label={label}>
          {visible.map((row) => (
            <li className={list.row} key={row.id}>
              <strong>{row.title}</strong>
              <span className={list.meta}>{row.time}</span>
              {row.description}
              <div className="flex flex-wrap gap-2">{row.actions}</div>
            </li>
          ))}
        </ul>
        {footer}
      </>
    );
  return (
    <Table variant="secondary" className={table.table}>
      <Table.ScrollContainer className={table.scroll}>
        <Table.Content aria-label={label} className={table.content}>
          <Table.Header>
            <Table.Column isRowHeader className={table.column}>
              {label}
            </Table.Column>
            <Table.Column className={table.column}>Details</Table.Column>
            <Table.Column className={table.column}>Actions</Table.Column>
          </Table.Header>
          <Table.Body>
            {visible.map((row) => (
              <Table.Row key={row.id} id={row.id} className={table.row}>
                <Table.Cell className={table.cell}>
                  <span className={table.primary}>{row.title}</span>
                  <span className={table.secondary}>{row.time}</span>
                </Table.Cell>
                <Table.Cell className={table.cell}>{row.description || '—'}</Table.Cell>
                <Table.Cell className={table.cell}>
                  <div className="flex flex-wrap gap-2">{row.actions}</div>
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
      {footer}
    </Table>
  );
}

export function Health({ initial, checkedAt }: { initial: HealthData; checkedAt: number }) {
  const compact = useMobile();
  const [data, setData] = useState(initial);
  const [synced, setSynced] = useState(checkedAt);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [task, open] = useState<Task>();
  const [tab, setTab] = useState('review');
  const { status, incident, backup, review, mail, incidents, events } = data;
  const active = incident?.phase === 'Resolved' ? undefined : incident;
  const windowSet = status.start && status.end && Date.parse(status.end) > synced;
  const service = status.paused ? 'Scheduled maintenance' : status.state;

  async function refresh() {
    setBusy(true);
    try {
      setData(await control({ action: 'health' }));
      setSynced(Date.now());
      setStale(false);
    } catch {
      setStale(true);
    } finally {
      setBusy(false);
    }
  }
  async function submit(command: Record<string, unknown>) {
    try {
      await control(command);
    } catch {
      return 'Couldn’t confirm this change. Refresh and check the history before trying again.';
    }
    open(undefined);
    toast.success('System health updated');
    await refresh();
  }
  const details = (title: string, values: Record<string, string | undefined>) => (
    <Button size="sm" variant="outline" onPress={() => open({ action: 'details', title, fields: values })}>
      View details
    </Button>
  );
  const rows: Row[] =
    tab === 'review'
      ? review.map((row) => ({
          id: row.id,
          title: row.reference || 'Interrupted save',
          time: local(row.started),
          description: row.action + ' · ' + row.result,
          actions: (
            <Button size="sm" variant="outline" onPress={() => open({ action: 'resolve', row })}>
              Review save
            </Button>
          ),
        }))
      : tab === 'email'
        ? mail.map((row) => ({
            id: row.id,
            title: row.reference,
            time: local(row.at),
            description: [
              row.status,
              'Attempt ' + row.attempt_no,
              row.superseded ? 'Superseded' : row.retry_at ? 'Retry ' + local(row.retry_at) : '',
            ]
              .filter(Boolean)
              .join(' · '),
            actions: (
              <>
                {!row.superseded && row.retry_at && Date.parse(row.retry_at) > synced && (
                  <Button size="sm" variant="outline" onPress={() => open({ action: 'retry', row })}>
                    Queue retry
                  </Button>
                )}
                <Button variant="outline" size="sm" onPress={() => open({ action: 'mailReview', row })}>
                  Log provider check
                </Button>
              </>
            ),
          }))
        : tab === 'incidents'
          ? incidents.map((row) => ({
              id: row.id,
              title: row.latest.phase === 'Resolved' ? 'Resolved' : row.latest.state || 'Incident',
              time: local(row.detected),
              description: row.latest.impact || '',
              actions: details('Incident details', {
                Detected: local(row.detected),
                Acknowledged: row.acknowledged && local(row.acknowledged),
                Resolved: row.resolved && local(row.resolved),
                Duration: Math.ceil(row.seconds / 60) + ' min',
                ...fields(row.latest),
              }),
            }))
          : events.map(({ at, event, actor_id }, index) => ({
              id: at + index,
              title: labels[event.action] || 'System event',
              time: local(at),
              description: summary(event),
              actions: details(labels[event.action] || 'System event', {
                Time: local(at),
                ...fields(event),
                'Staff ID': actor_id,
              }),
            }));

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className={page.title} id="health-heading">
            System health
          </h1>
          <p className="mt-1 text-xs text-muted">Last checked {local(synced)} Manila</p>
        </div>
        <Button size="sm" variant="outline" isPending={busy} onPress={() => void refresh()}>
          {compact ? 'Refresh' : 'Refresh status'}
        </Button>
      </div>
      <div className={page.grid + ' content-start'}>
        {stale && (
          <p role="alert" className="text-danger">
            Refresh failed. These are the last verified records.
          </p>
        )}
        <div className="grid gap-4 lg:grid-cols-3">
          <StaffTile label="Service status">
            <Chip
              className="self-start"
              size="sm"
              variant="soft"
              color={
                service === 'Operational' ? 'success' : service === 'Major outage' ? 'danger' : 'warning'
              }
            >
              <Chip.Label>{service}</Chip.Label>
            </Chip>
            <p className="break-words">{active?.impact || 'No active incident reported.'}</p>
            <Button
              size="sm"
              className="mt-auto self-start"
              onPress={() => open({ action: 'incident', active })}
            >
              <StaffIcon name="edit" />
              {active ? 'Update incident' : 'Report incident'}
            </Button>
          </StaffTile>
          <StaffTile label="Maintenance">
            {windowSet ? (
              <p>
                {local(status.start!)} – {local(status.end!)} Manila
              </p>
            ) : (
              <p>No maintenance scheduled.</p>
            )}
            <div className="mt-auto flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onPress={() =>
                  open({
                    action: 'schedule',
                    start: windowSet ? status.start : undefined,
                    end: windowSet ? status.end : undefined,
                  })
                }
              >
                <StaffIcon name="clock" />
                {windowSet ? 'Edit window' : 'Schedule maintenance'}
              </Button>
              {windowSet && (
                <Button size="sm" variant="outline" onPress={() => open({ action: 'cancel' })}>
                  Clear window
                </Button>
              )}
            </div>
          </StaffTile>
          <StaffTile label="Backup verification">
            {backup && (
              <Chip
                size="sm"
                className="self-start"
                color={backup.verified ? 'success' : 'danger'}
                variant="soft"
              >
                <Chip.Label>{backup.verified ? 'Verified' : 'Failed'}</Chip.Label>
              </Chip>
            )}
            <p className="break-words">{backup?.note || 'No recovery drill recorded.'}</p>
            <Button
              size="sm"
              variant="outline"
              className="mt-auto self-start"
              onPress={() => open({ action: 'backup' })}
            >
              <StaffIcon name="edit" />
              Record backup check
            </Button>
          </StaffTile>
        </div>
        <Card className={page.tile}>
          <Tabs selectedKey={tab} onSelectionChange={(key) => setTab(String(key))} variant="secondary">
            <Tabs.ListContainer>
              <Tabs.List aria-label="System records">
                {Object.entries({
                  review:
                    (compact ? 'Review' : 'Needs review') + (review.length ? ' (' + review.length + ')' : ''),
                  email: 'Email',
                  incidents: 'Incidents',
                  history: 'History',
                }).map(([id, label]) => (
                  <Tabs.Tab key={id} id={id} className="px-1 text-xs sm:px-2 sm:text-sm">
                    {label}
                    <Tabs.Indicator className="rounded-none" />
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.ListContainer>
            <Tabs.Panel id={tab} className="pt-4">
              <Records
                key={tab}
                rows={rows}
                label={
                  tab === 'review'
                    ? 'Save'
                    : tab === 'email'
                      ? 'Delivery'
                      : tab === 'incidents'
                        ? 'Incident'
                        : 'Event'
                }
              >
                {tab === 'review' ? (
                  <EmptyState
                    scene="requests"
                    title="No saves need review"
                    description="Interrupted saves appear here for verification."
                  />
                ) : tab === 'email' ? (
                  <EmptyState
                    scene="bell"
                    title="No delivery issues"
                    description="Failed and unverified emails appear here."
                  />
                ) : tab === 'incidents' ? (
                  <EmptyState
                    scene="desk"
                    title="No incidents recorded"
                    description="Reported incidents and their resolutions appear here."
                  />
                ) : (
                  <EmptyState
                    scene="calendar"
                    title="No history yet"
                    description="System updates and daily list activity appear here."
                  />
                )}
              </Records>
            </Tabs.Panel>
          </Tabs>
        </Card>
        {task && <HealthDialog task={task} close={() => open(undefined)} submit={submit} />}
      </div>
    </>
  );
}
