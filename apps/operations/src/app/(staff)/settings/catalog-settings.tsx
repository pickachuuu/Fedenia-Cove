import { PhotoEditor, useSpacePhotos } from '../../../features/space-photos/space-photos';
import { ActivitiesTable } from '../activities/activities-table';
import { PromotionsTable } from './promotions-table';
import { EligibleSpaces } from './eligible-spaces';
import { StaffDialog, useDraft, useSteps } from '../../../components/dialogs/dialog';
import dialog from '../../../components/dialogs/dialog.module.css';
import { useState } from 'react';
import { useStore } from 'zustand';
import { Disclosure } from '@heroui/react/disclosure';
import { Button } from '@heroui/react/button';
import { TextField } from '@heroui/react/textfield';
import { Label } from '@heroui/react/label';
import { Input } from '@heroui/react/input';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { Choice } from '../../../features/reservations/choice';
import { BookingDatePicker } from '../../../features/reservations/booking-date-picker';
import {
  defaultPolicy,
  emptyCatalog,
  addDays,
  catalogProblem,
  formatMoney,
  parseDepositAmount,
  type Addon,
  type Promotion,
  type Catalog,
} from '../../../features/reservations/preview-data';
import styles from './settings.module.css';
import page from '../staff-page.module.css';

const bases = {
  booking: 'Per booking',
  ride: 'Per ride',
  night: 'Per night',
  person: 'Per person',
  'person-night': 'Per person per night',
};
const dates = {
  from: 'Booking from',
  to: 'Booking through',
  first: 'First stay date',
  last: 'Last stay date',
};
type Item = Addon | Promotion;
export function CatalogSettings({
  promotions = false,
  activities = false,
}: {
  promotions?: boolean;
  activities?: boolean;
}) {
  const { workspace, save, showSaveNotice } = useReservationPreview();
  const { rooms, policy = defaultPolicy, startDate } = useStore(workspace);
  const catalog = policy.catalog ?? emptyCatalog;
  const [item, setItem] = useState<Item>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function persist(next: Catalog) {
    const issue = catalogProblem(next, rooms);
    if (issue) {
      if (!item) setError(issue);
      return issue;
    }
    setBusy(true);
    const result = await save({ kind: 'policy', policy: { ...policy, catalog: next } });
    setBusy(false);
    if (!item || !result) setError(result ?? '');
    if (!result) {
      setItem(undefined);
      showSaveNotice(
        promotions ? 'Promotion saved' : activities ? 'Activity saved' : 'Pricing catalog saved',
      );
    }
    return result;
  }
  function replace(entry: Item) {
    if ('id' in entry)
      return persist({ ...catalog, addons: [...catalog.addons.filter((a) => a.id !== entry.id), entry] });
    return persist({
      ...catalog,
      promotions: [...catalog.promotions.filter((p) => p.code !== entry.code), entry],
    });
  }
  const editor = item ? (
    <CatalogEditor initial={item} catalog={catalog} close={() => setItem(undefined)} replace={replace} />
  ) : (
    error && <p role="alert">{error}</p>
  );

  if (promotions)
    return (
      <section className={page.tile + ' ' + styles.policy}>
        <header className={styles.categoryHeader}>
          <h2>Promotions</h2>
          <Button
            size="sm"
            aria-haspopup="dialog"
            isDisabled={busy}
            onPress={() =>
              setItem({
                code: '',
                percent: true,
                amount: 10,
                limit: 100,
                minimum: 0,
                nights: 1,
                rooms: [],
                enabled: true,
                from: startDate,
                to: addDays(startDate, 365),
                first: startDate,
                last: addDays(startDate, 365),
              })
            }
          >
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            >
              <path d="M3 4h9l9 9-8 8-10-10z" />
              <circle cx="8" cy="8" r="1.25" />
            </svg>
            Create promotion
          </Button>
        </header>
        <PromotionsTable
          promotions={catalog.promotions}
          today={startDate}
          busy={busy}
          edit={setItem}
          toggle={(row) => replace({ ...row, enabled: !row.enabled })}
        />
        {editor}
      </section>
    );
  const items = catalog.addons.filter((row) => (row.category === 'activity') === activities);
  function addItem() {
    setItem({
      id: crypto.randomUUID(),
      category: activities ? 'activity' : 'addon',
      name: '',
      description: '',
      basis: 'booking',
      amount: 0,
      limit: 1,
      rooms: [],
      enabled: true,
    });
  }
  if (activities)
    return (
      <>
        <ActivitiesTable
          items={items}
          rooms={rooms}
          busy={busy}
          add={addItem}
          edit={setItem}
          toggle={(row) => replace({ ...row, enabled: !row.enabled })}
        />
        {editor}
      </>
    );
  return (
    <section className={page.tile + ' ' + styles.policy}>
      <h2>Extra guests</h2>
      <form
        className={styles.guestFees}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const fee = parseDepositAmount(String(data.get('fee')));
          const included = Object.fromEntries(
            rooms.map((r) => [r.id, Number(data.get('included-' + r.id) || r.occupancy)]),
          );
          if (fee === undefined || Object.values(included).some((n) => !Number.isInteger(n) || n < 0))
            return setError('Check the guest allowances and fee.');
          void persist({ ...catalog, fee, included });
        }}
      >
        <TextField
          className={styles.fee}
          name="fee"
          inputMode="decimal"
          defaultValue={String(catalog.fee / 100)}
        >
          <Label>Extra person per night or visit (PHP)</Label>
          <Input />
        </TextField>
        <Button type="submit" className={styles.save} isDisabled={busy || !!item}>
          Save guest fees
        </Button>
        <Disclosure className={styles.allowances}>
          <Disclosure.Heading level={3}>
            <Disclosure.Trigger className={styles.allowanceTrigger}>
              Included guests by space
              <Disclosure.Indicator />
            </Disclosure.Trigger>
          </Disclosure.Heading>
          <Disclosure.Content>
            <Disclosure.Body className={styles.allowanceBody}>
              <p className={styles.hint}>
                Combine allowances across selected spaces. Capacity limits still apply.
              </p>
              <div className={styles.allowanceGrid}>
                {rooms.map((room) => (
                  <TextField
                    key={room.id}
                    className={styles.allowance}
                    name={'included-' + room.id}
                    inputMode="numeric"
                    defaultValue={String(catalog.included[room.id] ?? room.occupancy)}
                  >
                    <Label>
                      {room.name}
                      <span className={styles.hint}>Max {room.occupancy}</span>
                    </Label>
                    <Input />
                  </TextField>
                ))}
              </div>
            </Disclosure.Body>
          </Disclosure.Content>
        </Disclosure>
      </form>
      <header className={styles.categoryHeader}>
        <div>
          <h2>Add-ons</h2>
          <p className={styles.hint}>Staff manage stock manually.</p>
        </div>
        <Button variant="outline" aria-haspopup="dialog" isDisabled={busy} onPress={addItem}>
          Add extra
        </Button>
      </header>
      {items.map((row) => (
        <div className={styles.categoryHeader} key={row.id}>
          <div>
            {row.name} · {bases[row.basis]}
            <p className={styles.hint}>
              {formatMoney(row.amount)} · Limit {row.limit} per booking ·{' '}
              {row.enabled ? 'Active' : 'Disabled'}
            </p>
          </div>
          <div className={styles.checks}>
            <Button
              size="sm"
              variant="outline"
              aria-haspopup="dialog"
              isDisabled={busy}
              onPress={() => setItem(row)}
            >
              Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              isDisabled={!!item || busy}
              onPress={() => replace({ ...row, enabled: !row.enabled })}
            >
              {row.enabled ? 'Disable' : 'Enable'}
            </Button>
          </div>
        </div>
      ))}

      {editor}
    </section>
  );
}

function CatalogEditor({
  initial,
  catalog,
  close,
  replace,
}: {
  initial: Item;
  catalog: Catalog;
  close(): void;
  replace(value: Item): Promise<string | undefined>;
}) {
  const { workspace } = useReservationPreview();
  const rooms = useStore(workspace, (state) => state.rooms);
  const { draft, update, form } = useDraft({
    item: initial,
    name: 'id' in initial ? initial.name : '',
    description: 'id' in initial ? initial.description : '',
    code: 'code' in initial ? initial.code : '',
    nights: 'code' in initial ? String(initial.nights) : '',
    minimum: 'code' in initial ? String(initial.minimum / 100) : '',
    amount: String('percent' in initial && initial.percent ? initial.amount : initial.amount / 100),
    limit: String(initial.limit),
  });
  const gallery = useSpacePhotos('id' in initial && initial.photoId ? [initial.photoId] : []);
  const steps = useSteps();
  const { item } = draft;
  const setItem = (value: Item) => update({ item: value });
  type Key = Exclude<keyof typeof draft, 'item'>;
  function input(key: Key, label: string) {
    return (
      <TextField name={key} value={draft[key]} onChange={(value) => update({ [key]: value })}>
        <Label>{label}</Label>
        <Input />
      </TextField>
    );
  }
  const limit = Number(draft.limit);
  const amount =
    'percent' in item && item.percent ? Number(draft.amount) : parseDepositAmount(draft.amount.trim());
  const code = 'code' in item ? item.code || draft.code.trim().toUpperCase() : '';
  function validate(index: number) {
    if (gallery.problem) return gallery.problem;
    if ('id' in item)
      return draft.name.trim()
        ? undefined
        : item.category === 'activity'
          ? 'Enter an activity name.'
          : 'Enter an add-on name.';
    if (index === 0) {
      if (!/^[A-Z0-9_-]{1,32}$/.test(code) || (!item.code && catalog.promotions.some((p) => p.code === code)))
        return 'Enter a unique code using letters, numbers, underscores or hyphens.';
      if (item.percent && Number(draft.amount) > 100) return 'Discount cannot exceed 100%.';
      return amountError();
    }
    if (!item.from || !item.to || !item.first || !item.last || item.from > item.to || item.first > item.last)
      return 'Choose valid booking and stay date ranges.';
  }
  function amountError() {
    if (!amount || !Number.isSafeInteger(amount) || amount < 0 || !Number.isSafeInteger(limit) || limit < 1)
      return 'Enter a positive price or whole discount and a positive limit.';
    if ('id' in item && limit > 999) return 'Enter a limit of up to 999.';
  }
  async function submit() {
    const issue = gallery.problem ?? amountError();
    if (issue || !amount) return issue;
    if ('id' in item)
      return replace({
        ...item,
        photoId: gallery.ids[0],
        name: draft.name.trim(),
        description: draft.description.trim(),
        amount,
        limit,
      });
    const minimum = parseDepositAmount(draft.minimum.trim());
    const nights = Number(draft.nights);
    if (minimum === undefined || !Number.isInteger(nights) || nights < 1 || nights > 365)
      return 'Enter a minimum total and 1 to 365 nights.';
    return replace({ ...item, code, minimum, nights, amount, limit });
  }
  const title =
    'id' in initial
      ? (initial.name ? 'Edit ' : 'Add ') + (initial.category === 'activity' ? 'activity' : 'extra')
      : initial.code
        ? 'Edit promotion'
        : 'Create promotion';
  return (
    <StaffDialog
      icon="payments"
      title={title}
      action="Save item"
      form={{ ...form, dirty: form.dirty || gallery.changed }}
      close={close}
      save={submit}
      steps={{
        ...steps,
        labels: 'id' in item ? ['Details', 'Pricing'] : ['Offer', 'Dates', 'Eligibility'],
        validate,
      }}
    >
      {'id' in item ? (
        steps.step === 0 ? (
          <>
            {input('name', item.category === 'activity' ? 'Activity name' : 'Add-on name')}
            {input('description', 'Description')}
            <Choice
              popoverClassName={dialog.choiceMenu}
              label="Billing"
              value={item.basis}
              options={bases}
              set={(v) => setItem({ ...item, basis: v as Addon['basis'] })}
            />
            {item.category === 'activity' && <PhotoEditor gallery={gallery} single />}
          </>
        ) : (
          <>
            <div className={styles.pair}>
              {input('amount', 'Amount (PHP)')}
              {input('limit', 'Limit per booking')}
            </div>
            {!item.enabled && (
              <p className={styles.hint}>
                This item stays disabled until you enable it in the catalog. Confirm the price and
                availability first.
              </p>
            )}

            <EligibleSpaces
              rooms={rooms}
              selected={item.rooms}
              change={(rooms) => setItem({ ...item, rooms })}
            />
          </>
        )
      ) : steps.step === 0 ? (
        <>
          {item.code ? <strong>{item.code}</strong> : input('code', 'Promotion code')}
          <Choice
            popoverClassName={dialog.choiceMenu}
            label="Discount"
            value={item.percent ? 'percent' : 'fixed'}
            options={{ percent: 'Percentage', fixed: 'Fixed pesos' }}
            set={(v) =>
              update({ item: { ...item, percent: v === 'percent' }, amount: v === 'percent' ? '10' : '100' })
            }
          />

          <div className={styles.pair}>
            {item.percent ? input('amount', 'Discount (%)') : input('amount', 'Amount (PHP)')}
            {input('limit', 'Total uses')}
          </div>
        </>
      ) : steps.step === 1 ? (
        <div className={dialog.pair}>
          {(Object.keys(dates) as (keyof typeof dates)[]).map((k) => (
            <BookingDatePicker
              key={k}
              label={dates[k]}
              value={item[k]}
              onChange={(v) => setItem({ ...item, [k]: v })}
            />
          ))}
        </div>
      ) : (
        <>
          <div className={styles.pair}>
            {input('nights', 'Minimum nights')}
            {input('minimum', 'Minimum eligible total (PHP)')}
          </div>

          <EligibleSpaces
            rooms={rooms}
            selected={item.rooms}
            change={(rooms) => setItem({ ...item, rooms })}
          />
        </>
      )}
    </StaffDialog>
  );
}
