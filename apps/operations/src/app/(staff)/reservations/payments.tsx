'use client';

import { Button } from '@heroui/react/button';
import { Card } from '@heroui/react/card';
import { Chip } from '@heroui/react/chip';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { TextField } from '@heroui/react/textfield';
import { StaffTableFilterSelect } from '../staff-table-filters';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { formatMoney } from '../../../features/reservations/preview-data';
import type { Charge, PaymentAction, Refund } from '../../../../../../supabase/functions/_shared/payments/types';
import { paymentAction } from './payment-action';
import styles from './payments.module.css';

const date = (at: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila' }).format(new Date(at));
const stamp = (at: string) =>
  new Date(at).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
const money = (value: number | null | undefined) => (value == null ? 'Pending' : formatMoney(value));
const centavos = (value: FormDataEntryValue | null) => Math.round(Number(value) * 100);
const pending = (r: Refund) => r.status === 'processing' || (r.status === 'succeeded' && !r.applied_at);
const filters = ['Unresolved', 'Late', 'Unmatched', 'Refunds', 'Discrepancies'];
const matches = (p: Charge, filter: string) => {
  switch (filter) {
    case 'Unresolved':
      return (p.reason && !p.closed_at) || p.refunds.some(pending);
    case 'Late':
      return p.reason === 'Late or cancelled payment';
    case 'Unmatched':
      return p.reason === 'Unmatched session';
    case 'Refunds':
      return p.refunds.length > 0;
    case 'Discrepancies':
      return !!p.reason || p.currency !== 'PHP' || (p.fee != null && p.net != null && p.amount - p.fee !== p.net);
    default:
      return true;
  }
};

function Amount({ name, label, max }: { name: string; label: string; max?: number }) {
  return (
    <TextField isRequired>
      <Label>{label}</Label>
      <Input
        name={name}
        type="number"
        min={max != null ? 0 : undefined}
        max={max != null ? max / 100 : undefined}
        step="0.01"
        required
      />
    </TextField>
  );
}

export function Payments({ today }: { today: string }) {
  const [day, setDay] = useState(today);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const cache = useQueryClient();
  const key = ['paymongo', day];
  const report = useQuery({
    queryKey: key,
    queryFn: () => paymentAction(day, { op: 'report' }),
    refetchInterval: 60000,
    retry: false,
  });
  const update = useMutation({
    mutationFn: async (action: PaymentAction) => {
      const result = await paymentAction(day, action);
      if (!result) throw Error('Payment unavailable');
      return result;
    },
    onSuccess: (data) => {
      cache.setQueryData(key, data);
      void cache.invalidateQueries({ queryKey: ['operations-demo'] });
    },
  });
  const data = report.data;
  const locked = update.isPending || report.isFetching;
  const rows = data?.payments ?? [];
  const daily = rows.filter((p) => date(p.paid_at) === day && p.currency === 'PHP');
  const refunds = rows
    .filter((p) => p.currency === 'PHP')
    .flatMap((p) => p.refunds)
    .filter((r) => r.status === 'succeeded' && date(r.updated_at) === day)
    .reduce((a, r) => a + r.amount, 0);
  const gross = daily.reduce((a, p) => a + p.amount, 0);
  const fees = daily.some((p) => p.fee == null) ? null : daily.reduce((a, p) => a + p.fee!, 0);
  const net = daily.some((p) => p.net == null) ? null : daily.reduce((a, p) => a + p.net!, 0) - refunds;
  const include = (values: (string | null)[]) => values.join(' ').toLowerCase().includes(search.trim().toLowerCase());
  const filtered = rows.filter(
    (p) =>
      matches(p, filter) &&
      include([p.id, p.reference, p.session_id, ...Object.keys(p.allocations), ...p.refunds.map((r) => r.id)])
  );
  const open =
    filter === 'all' || filter === 'Unresolved'
      ? (data?.unresolved.filter((a) => include([a.reference, a.session])) ?? [])
      : [];
  return (
    <Card className={styles.panel}>
      <div className={styles.row}>
        <div>
          <h2>Online payments</h2>
          <p>PayMongo · Test mode · Manila time</p>
        </div>
        <TextField>
          <Label>Collection date</Label>
          <Input
            type="date"
            value={day}
            disabled={update.isPending}
            onChange={(e) => {
              if (e.target.value) {
                setDay(e.target.value);
                update.reset();
              }
            }}
          />
        </TextField>
        <Button variant="outline" isDisabled={locked} onPress={() => void report.refetch()}>
          Refresh
        </Button>
      </div>
      {!data ? (
        <p role="status">
          {report.isFetching ? 'Loading payments…' : 'Payment service unavailable. Check the staging configuration.'}
        </p>
      ) : (
        <>
          <dl className={styles.metrics}>
            <div>
              <dt>Collected</dt>
              <dd>{money(gross)}</dd>
            </div>
            <div>
              <dt>Refunded</dt>
              <dd>{money(refunds)}</dd>
            </div>
            {data.admin && (
              <>
                <div>
                  <dt>Provider fees</dt>
                  <dd>{money(fees)}</dd>
                </div>
                <div>
                  <dt>Expected net</dt>
                  <dd>{money(net)}</dd>
                </div>
              </>
            )}
          </dl>
          {data.admin && (
            <details key={day}>
              <summary>
                Daily settlement ·{' '}
                {data.settlement
                  ? data.settlement.reference + ' · ' + money(data.settlement.amount)
                  : 'Awaiting comparison'}
              </summary>
              <p>
                Compare PHP transactions for this date with the dashboard. Payout dates may differ. Saving records your
                comparison only.
              </p>
              {data.settlement && net != null && <strong>Difference {money(data.settlement.amount - net)}</strong>}
              <form
                className={styles.row}
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  update.mutate({
                    op: 'settle',
                    reference: String(f.get('reference')),
                    amount: centavos(f.get('amount')),
                  });
                }}
              >
                <TextField isRequired>
                  <Label>Settlement reference</Label>
                  <Input name="reference" maxLength={120} required />
                </TextField>
                <Amount name="amount" label="Dashboard net (PHP)" />
                <Button type="submit" isDisabled={locked}>
                  Save comparison
                </Button>
              </form>
            </details>
          )}
          <div className={styles.filters}>
            <TextField value={search} onChange={setSearch}>
              <Label>Find a booking, session, payment or refund</Label>
              <Input type="search" />
            </TextField>
            <StaffTableFilterSelect
              label="Payment status"
              value={filter}
              options={Object.fromEntries(filters.map((f) => [f, f]))}
              onChange={setFilter}
            />
          </div>
          <section aria-label="Payments and reviews">
            <p>Includes unresolved items from all dates. Daily totals include PHP transactions only.</p>
            {!!data.backlog && <p role="alert">{data.backlog} provider events need reconciliation.</p>}
            {update.isError && (
              <p role="alert">Couldn’t verify this change. Refresh and check the amounts before retrying.</p>
            )}
            {update.isSuccess && <p role="status">Payment records refreshed.</p>}
            {!filtered.length && !open.length && <p className={styles.empty}>No matching payments</p>}
            {open.map((a) => (
              <div className={styles.item} key={a.reference}>
                <strong>
                  {a.reference} · {money(a.amount)}
                </strong>
                <p>
                  {a.state} · Hold deadline {stamp(a.deadline)} {a.failures >= 3 ? '· Check provider status' : ''}
                </p>
                <p>{a.session}</p>
              </div>
            ))}
            {filtered.map((p) => (
              <article key={p.id} className={styles.item}>
                <div className={styles.row}>
                  <strong>
                    {p.reference ?? 'Unmatched'} ·{' '}
                    {p.currency === 'PHP' ? money(p.amount) : p.currency + ' ' + (p.amount / 100).toFixed(2)}
                  </strong>
                  <Chip color={p.credited ? 'success' : p.closed_at ? 'default' : 'warning'}>
                    {p.credited ? 'Credited' : p.closed_at ? 'Review closed' : p.reason}
                  </Chip>
                  <span>
                    {p.method} · {stamp(p.paid_at)}
                  </span>
                </div>
                <p>
                  {p.id} · {p.session_id}
                </p>
                {Object.keys(p.allocations).length > 1 &&
                  Object.entries(p.allocations).map(([ref, value]) => (
                    <div key={ref}>
                      {ref} · {money(value)}
                    </div>
                  ))}
                {data.admin && p.currency === 'PHP' && (
                  <p>
                    Fee {money(p.fee)} · Net {money(p.net)}
                  </p>
                )}
                {p.outcome && <p>Review outcome · {p.outcome}</p>}
                {p.refunds.map((r) => (
                  <div key={r.id}>
                    <strong>
                      Refund · {r.id} · {p.currency === 'PHP' ? money(r.amount) : p.currency + ' ' + (r.amount / 100).toFixed(2)} · {r.status}
                    </strong>
                    <p>
                      {stamp(r.updated_at)} · {r.reason}
                    </p>
                    {r.allocations &&
                      Object.entries(r.allocations).map(([ref, value]) => (
                        <p key={ref}>
                          {ref} · Returned {money(value)}
                        </p>
                      ))}
                    {r.status === 'succeeded' && !r.applied_at && (
                      <>
                        <p>Needs allocation to the original bookings.</p>
                        {data.admin && (
                          <form
                            className={styles.row}
                            onSubmit={(e) => {
                              e.preventDefault();
                              const f = new FormData(e.currentTarget);
                              update.mutate({
                                op: 'allocate',
                                id: r.id,
                                allocations: Object.fromEntries(
                                  Object.keys(p.allocations).map((ref) => [ref, centavos(f.get(ref))])
                                ),
                              });
                            }}
                          >
                            {Object.keys(p.allocations).length > 1 &&
                              Object.entries(p.allocations).map(([ref, n]) => (
                                <Amount key={ref} name={ref} label={ref + ' (PHP)'} max={n} />
                              ))}
                            <Button type="submit" isDisabled={locked}>
                              Apply verified refund
                            </Button>
                          </form>
                        )}
                      </>
                    )}
                  </div>
                ))}
                {data.admin && (
                  <details>
                    <summary>Verify refunds {p.reason && !p.closed_at ? 'or resolve review' : ''}</summary>
                    <p>Approve and issue refunds in PayMongo. These controls never transfer funds.</p>
                    <Button
                      variant="outline"
                      isDisabled={locked}
                      onPress={() => update.mutate({ op: 'verify', id: p.id })}
                    >
                      Check PayMongo refunds
                    </Button>
                    {p.reason && !p.closed_at && (
                      <form
                        className={styles.row}
                        onSubmit={(e) => {
                          e.preventDefault();
                          update.mutate({
                            op: 'resolve',
                            id: p.id,
                            outcome: String(new FormData(e.currentTarget).get('outcome')),
                          });
                        }}
                      >
                        <TextField isRequired>
                          <Label>Resolution and evidence</Label>
                          <Input name="outcome" minLength={3} maxLength={500} required />
                        </TextField>
                        <Button type="submit" isDisabled={locked}>
                          Close review
                        </Button>
                      </form>
                    )}
                  </details>
                )}
              </article>
            ))}
          </section>
        </>
      )}
    </Card>
  );
}
