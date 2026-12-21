import { Confirmation, DetailDialog, Field, StaffDialog, useDraft } from '../../../components/dialogs/dialog';
import { BookingDatePicker } from '../../../features/reservations/booking-date-picker';
import { Choice } from '../../../features/reservations/choice';
import type { EventData, HealthData } from './types';

export type Task =
  | { action: 'incident'; active?: EventData }
  | { action: 'schedule'; start?: string; end?: string }
  | { action: 'cancel' | 'backup' }
  | { action: 'resolve'; row: HealthData['review'][number] }
  | { action: 'mailReview' | 'retry'; row: HealthData['mail'][number] }
  | { action: 'details'; title: string; fields: Record<string, string | undefined> };

const textError = (value: string) =>
  value.trim().length < 3 ? 'Enter at least three characters.' : undefined;
const manila = (iso?: string) =>
  iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16) : '';
const severity = {
  Degraded: 'Degraded',
  'Partial outage': 'Partial outage',
  'Major outage': 'Major outage',
  Recovering: 'Recovering',
};

export function HealthDialog({
  task,
  close,
  submit,
}: {
  task: Task;
  close(): void;
  submit(command: Record<string, unknown>): Promise<string | undefined>;
}) {
  const incident = task.action === 'incident' ? task.active : undefined;
  const schedule = task.action === 'schedule' ? task : undefined;
  const { draft, update, form } = useDraft({
    start: manila(schedule?.start),
    end: manila(schedule?.end),
    phase: incident ? (incident.phase === 'Detected' ? 'Acknowledged' : 'Update') : 'Detected',
    state: incident?.state ?? 'Degraded',
    impact: incident?.impact ?? '',
    step: '',
    cause: '',
    prevention: '',
    outcome: '',
    note: '',
  });
  const base = { close, form };
  const resolving = draft.phase === 'Resolved';
  const note = (
    <Field
      label="Verification notes"
      value={draft.note}
      set={(note) => update({ note })}
      maxLength={500}
      validate={textError}
      placeholder="What did you check and what happened?"
    />
  );
  switch (task.action) {
    case 'details':
      return (
        <DetailDialog title={task.title} icon="clock" close={close}>
          <dl className="grid gap-4 text-sm">
            {Object.entries(task.fields).map(
              ([label, value]) =>
                value && (
                  <div key={label}>
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className="break-words whitespace-pre-wrap">{value}</dd>
                  </div>
                ),
            )}
          </dl>
        </DetailDialog>
      );
    case 'retry':
      return (
        <Confirmation
          title="Queue another attempt?"
          icon="clock"
          action="Queue retry"
          close={close}
          save={() => submit({ action: 'retry', id: task.row.id })}
        >
          <p>Move the scheduled retry for {task.row.reference} to the next delivery run.</p>
        </Confirmation>
      );
    case 'cancel':
      return (
        <Confirmation
          title="Clear maintenance window?"
          icon="maintenance"
          action="Clear window"
          danger
          close={close}
          save={() => submit({ action: 'cancel' })}
        >
          <p>
            This removes the scheduled pause. If maintenance is underway, booking will reopen immediately.
          </p>
        </Confirmation>
      );
    case 'schedule':
      return (
        <StaffDialog
          {...base}
          icon="maintenance"
          title={task.start ? 'Edit maintenance' : 'Schedule maintenance'}
          subtitle="Online bookings and staff changes pause during this window. Both times are in Manila."
          action="Save window"
          save={async () => {
            const start = Date.parse(draft.start + '+08:00'),
              end = Date.parse(draft.end + '+08:00');
            if (!Number.isFinite(start) || !Number.isFinite(end)) return 'Enter both dates and times.';
            if (end <= start || end <= Date.now())
              return 'Choose an end time after the start and later than now.';
            return submit({
              action: 'schedule',
              start: new Date(start).toISOString(),
              end: new Date(end).toISOString(),
            });
          }}
        >
          <BookingDatePicker
            label="Starts"
            includeTime
            value={draft.start}
            onChange={(start) => update({ start })}
          />
          <BookingDatePicker label="Ends" includeTime value={draft.end} onChange={(end) => update({ end })} />
        </StaffDialog>
      );
    case 'incident':
      return (
        <StaffDialog
          {...base}
          icon="maintenance"
          title={incident ? 'Update incident' : 'Report incident'}
          subtitle="Guests can see the service status. Keep personal details out of the incident record."
          action={resolving ? 'Resolve incident' : 'Record event'}
          save={() =>
            submit({
              action: 'incident',
              id: incident?.id ?? crypto.randomUUID(),
              phase: draft.phase,
              state: resolving ? 'Operational' : draft.state,
              impact: draft.impact.trim(),
              step: draft.step.trim(),
              ...(resolving ? { cause: draft.cause.trim(), prevention: draft.prevention.trim() } : {}),
            })
          }
        >
          {incident && (
            <Choice
              label="Stage"
              value={draft.phase}
              set={(phase) => update({ phase })}
              options={{ Acknowledged: 'Acknowledged', Update: 'Update', Resolved: 'Resolved' }}
            />
          )}
          {resolving ? (
            <p>Resolving this incident sets the service status to Operational.</p>
          ) : (
            <Choice
              label="Service status"
              options={severity}
              value={draft.state}
              set={(state) => update({ state })}
            />
          )}
          <Field
            label="Impact"
            value={draft.impact}
            set={(impact) => update({ impact })}
            maxLength={500}
            validate={textError}
          />
          <Field
            label="Response"
            value={draft.step}
            set={(step) => update({ step })}
            maxLength={500}
            validate={textError}
          />
          {resolving && (
            <>
              <Field
                label="Cause"
                value={draft.cause}
                set={(cause) => update({ cause })}
                maxLength={500}
                validate={textError}
              />
              <Field
                label="Prevention"
                value={draft.prevention}
                set={(prevention) => update({ prevention })}
                maxLength={500}
                validate={textError}
              />
            </>
          )}
        </StaffDialog>
      );
    case 'backup':
      return (
        <StaffDialog
          {...base}
          icon="clock"
          title="Record backup check"
          action="Save result"
          subtitle="Record a completed recovery drill. This does not run a backup."
          save={async () =>
            draft.outcome
              ? submit({ action: 'backup', verified: draft.outcome === 'verified', note: draft.note.trim() })
              : 'Select the result of the check.'
          }
        >
          <Choice
            label="Result"
            value={draft.outcome}
            set={(outcome) => update({ outcome })}
            options={{ verified: 'Verified', failed: 'Failed' }}
          />
          {note}
        </StaffDialog>
      );
    case 'mailReview':
      return (
        <StaffDialog
          {...base}
          icon="edit"
          title="Record provider check"
          action="Save check"
          subtitle={
            'Check delivery for ' +
            task.row.reference +
            ' with the provider. Saving this entry will not resend an email.'
          }
          save={() => submit({ action: 'mailReview', id: task.row.id, note: draft.note.trim() })}
        >
          {note}
        </StaffDialog>
      );
    case 'resolve':
      return (
        <StaffDialog
          {...base}
          icon="edit"
          title="Review interrupted save"
          action="Record resolution"
          subtitle={[task.row.reference, task.row.action, task.row.result].filter(Boolean).join(' · ')}
          save={() =>
            submit({
              action: 'resolve',
              id: task.row.id,
              actor: task.row.actor_id,
              result: task.row.result,
              note: draft.note.trim(),
            })
          }
        >
          <p>
            Verify the booking and payment history first.{' '}
            {task.row.result === 'pending' && 'Closing this attempt prevents it from saving later.'}
          </p>
          <p className="break-words text-sm text-muted">Staff ID {task.row.actor_id}</p>
          {note}
        </StaffDialog>
      );
  }
}
