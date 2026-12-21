import { EligibleSpaces } from './eligible-spaces';
import { StaffDialog, useDraft, useSteps } from '../../../components/dialogs/dialog';
import dialog from '../../../components/dialogs/dialog.module.css';
import { Button } from '@heroui/react/button';
import { Checkbox } from '@heroui/react/checkbox';
import { Input } from '@heroui/react/input';
import { TextField } from '@heroui/react/textfield';
import { Label } from '@heroui/react/label';
import { useState } from 'react';
import { useStore } from 'zustand';
import { BookingDatePicker } from '../../../features/reservations/booking-date-picker';
import { Choice } from '../../../features/reservations/choice';
import {
  adjustedRate,
  defaultPolicy,
  defaultTerms,
  formatMoney,
  rateLabels,
  ratesFor,
  rateSuffix,
  validatePricing,
  type PricingRule,
  type RateKind,
} from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import page from '../staff-page.module.css';
import styles from './settings.module.css';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fields = [
  ['depositPercent', 'Deposit (%)', 1, 100],
  ['cutoffHours', 'Cancellation cutoff (hours)', 0, 8760],
  ['minAdvance', 'Minimum advance (days)', 0, 3650],
  ['maxAdvance', 'Maximum advance (days)', 0, 3650],
  ['maxNights', 'Maximum nights', 1, 365],
] as const;
const percentLabel = (n: number) => (n > 0 ? '+' : '') + n + '%';
function period(rule: PricingRule) {
  if (rule.scope === 'date') return rule.date;
  if (rule.scope === 'season') return rule.from + ' – ' + rule.to;
  return rule.days.map((day) => weekdays[day]).join(', ');
}

function Checks<T extends string | number>({
  label,
  items,
  selected,
  compact = false,
  change,
}: {
  label: string;
  items: [T, string][];
  selected: T[];
  compact?: boolean;
  change(next: T[]): void;
}) {
  return (
    <fieldset className={styles.options} data-days={compact}>
      <legend>{label}</legend>
      <div className={styles.checks}>
        {items.map(([id, name]) => (
          <Checkbox
            key={id}
            isSelected={selected.includes(id)}
            onChange={(on) => change(on ? [...selected, id] : selected.filter((v) => v !== id))}
          >
            <Checkbox.Content>
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              <Label>{name}</Label>
            </Checkbox.Content>
          </Checkbox>
        ))}
      </div>
    </fieldset>
  );
}

function RuleEditor({
  initial,
  today,
  finish,
  cancel,
}: {
  initial?: PricingRule;
  today: string;
  finish(rule: PricingRule): void;
  cancel(): void;
}) {
  const { workspace } = useReservationPreview();
  const rooms = useStore(workspace, (state) => state.rooms);
  const { draft, update, form } = useDraft({
    name: initial?.name ?? '',
    percent: String(initial?.percent ?? 15),
    scope: String(initial?.scope ?? 'weekday'),
    days: initial?.scope === 'weekday' ? initial.days : [5, 6, 0],
    from: initial?.scope === 'season' ? initial.from : initial?.scope === 'date' ? initial.date : today,
    to: initial?.scope === 'season' ? initial.to : today,
    targets: initial?.rooms ?? [],
    kinds: initial?.kinds ?? [],
  });
  const { name, percent, scope, days, from, to, targets, kinds } = draft;
  const steps = useSteps();
  function validate(index: number) {
    const value = Number(percent);
    if (index === 0) {
      if (!name.trim() || !Number.isInteger(value) || !value || value < -99 || value > 1000)
        return 'Enter a name and a nonzero whole percentage from −99 to 1000.';
      return;
    }
    if (scope === 'weekday' ? !days.length : !from || (scope === 'season' && to < from))
      return 'Choose valid dates or weekdays.';
  }
  async function apply() {
    const value = Number(percent);
    const base = { name: name.trim(), enabled: initial?.enabled ?? true, percent: value, rooms: targets, kinds };
    finish(
      scope === 'date'
        ? { ...base, scope, date: from }
        : scope === 'season'
          ? { ...base, scope, from, to }
          : { ...base, scope: 'weekday', days },
    );
    return undefined;
  }
  return (
    <StaffDialog
      title={initial ? 'Edit pricing rule' : 'Add pricing rule'}
      icon="payments"
      steps={{ ...steps, labels: ['Rule', 'Schedule', 'Eligibility'], validate }}
      action="Apply to preview"
      form={form}
      close={cancel}
      save={apply}
    >
      {steps.step === 0 ? (
        <div className={styles.pair}>
          <TextField value={name} onChange={(value) => update({ name: value })}>
            <Label>Rule name</Label>
            <Input maxLength={256} placeholder="Weekend" />
          </TextField>
          <TextField value={percent} onChange={(value) => update({ percent: value })}>
            <Label>Adjustment (%)</Label>
            <Input placeholder="15 or -10" />
          </TextField>
        </div>
      ) : steps.step === 1 ? (
        <>
          <Choice
            popoverClassName={dialog.choiceMenu}
            label="Applies on"
            value={scope}
            set={(value) => update({ scope: value })}
            options={{ weekday: 'Recurring weekdays', season: 'Season', date: 'Specific date' }}
          />
          {scope === 'weekday' ? (
            <Checks
              label="Days"
              compact
              items={weekdays.map((v, i) => [i, v])}
              selected={days}
              change={(value) => update({ days: value })}
            />
          ) : (
            <div className={styles.pair}>
              <BookingDatePicker
                label={scope === 'date' ? 'Date' : 'First date'}
                value={from}
                onChange={(value) => update({ from: value })}
              />
              {scope === 'season' && (
                <BookingDatePicker
                  label="Last date (inclusive)"
                  value={to}
                  minimum={from}
                  onChange={(value) => update({ to: value })}
                />
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <Checks
            label="Rate types · leave empty for all"
            items={Object.entries(rateLabels) as [RateKind, string][]}
            selected={kinds}
            change={(value) => update({ kinds: value })}
          />
          <EligibleSpaces rooms={rooms} selected={targets} change={(targets) => update({ targets })} />
        </>
      )}
    </StaffDialog>
  );
}

export function RatesPolicies() {
  const { workspace, save, showSaveNotice } = useReservationPreview();
  const { policy = defaultPolicy, rooms, startDate } = useStore(workspace);
  const terms = policy.terms ?? defaultTerms;
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(([key]) => [key, String(terms[key])])));
  const [rules, setRules] = useState(policy.rules ?? []);
  const [editor, setEditor] = useState<number>();
  const [date, setDate] = useState(startDate);
  const [space, setSpace] = useState(rooms[0]?.id ?? '');
  const room = rooms.find((item) => item.id === space);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = { ...terms };
  for (const [key] of fields) next[key] = Number(values[key]);
  const problem = fields.some(
    ([key, , min, max]) =>
      !values[key].trim() || !Number.isInteger(next[key]) || next[key] < min || next[key] > max,
  )
    ? 'Check the whole-number limits for each setting.'
    : validatePricing(rules, rooms, next);
  async function submit() {
    setBusy(true);
    const issue = await save({ kind: 'policy', policy: { ...policy, terms: next, rules } });
    setBusy(false);
    setError(issue ?? '');
    if (!issue) showSaveNotice('Rates and policies saved');
  }
  return (
    <section className={page.tile + ' ' + styles.policy}>
      <div>
        <h2>Rates &amp; policies</h2>
        <p className={styles.hint}>
          Version {terms.version} · Existing bookings keep their agreed prices and terms.
        </p>
      </div>
      <div className={styles.pair}>
        {fields.map(([key, label, min, max]) => (
          <TextField
            key={key}
            inputMode="numeric"
            value={values[key]}
            onChange={(v) => setValues({ ...values, [key]: v })}
          >
            <Label>{label}</Label>
            <Input />
            <small className={styles.hint}>
              {min}–{max}
            </small>
          </TextField>
        ))}
      </div>
      <p className={styles.hint}>
        Minimum nights are set per space. Late cancellations need admin review. Refunds are manual.
      </p>
      <div>
        <h3>Pricing rules</h3>
        <p className={styles.hint}>
          Specific dates take priority over seasons, then weekdays. One adjustment applies per night or visit.
          Entire resort quotes stay manual.
        </p>
      </div>
      {rules.map((rule, i) => (
        <div key={i} className={styles.categoryHeader}>
          <div>
            <strong>
              {rule.name} · {percentLabel(rule.percent)}
            </strong>
            <p className={styles.hint}>
              {period(rule)} · {rule.enabled ? 'Active' : 'Disabled'}
            </p>
          </div>
          <div className={styles.checks}>
            <Button
              size="sm"
              variant="outline"
              aria-haspopup="dialog"
              isDisabled={busy}
              onPress={() => setEditor(i)}
            >
              Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              isDisabled={editor !== undefined || busy}
              onPress={() => setRules(rules.map((r) => (r === rule ? { ...r, enabled: !r.enabled } : r)))}
            >
              {rule.enabled ? 'Disable' : 'Enable'}
            </Button>
          </div>
        </div>
      ))}
      <Button
        aria-haspopup="dialog"
        className={styles.save}
        variant="outline"
        isDisabled={busy || rules.length >= 250}
        onPress={() => setEditor(rules.length)}
      >
        Add pricing rule
      </Button>
      {editor !== undefined && (
        <RuleEditor
          initial={rules[editor]}
          today={startDate}
          cancel={() => setEditor(undefined)}
          finish={(rule) => {
            const copy = [...rules];
            copy[editor] = rule;
            setRules(copy);
            setEditor(undefined);
          }}
        />
      )}
      {problem && <p role="alert">{problem}</p>}
      <h3>Price preview</h3>
      <div className={styles.pair}>
        <BookingDatePicker label="Stay date" value={date} onChange={setDate} />
        <Choice
          label="Space"
          value={space}
          set={setSpace}
          options={Object.fromEntries(rooms.map((r) => [r.id, r.name]))}
        />
      </div>
      {room &&
        date &&
        !problem &&
        ratesFor(room).map((rate) => {
          const { percent, price } = adjustedRate(rules, room.id, rate.kind, date, rate.price);
          return (
            <div key={rate.kind} className={styles.categoryHeader}>
              <span>
                {rateLabels[rate.kind]} · {percentLabel(percent)}
              </span>
              <strong>
                {formatMoney(price)} / {rateSuffix(rate)}
              </strong>
            </div>
          );
        })}
      {error && <p role="alert">{error}</p>}
      <Button className={styles.save} isDisabled={busy || !!problem || editor !== undefined} onPress={submit}>
        Save rates and policies
      </Button>
    </section>
  );
}
