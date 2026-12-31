import { useStore } from 'zustand';
import { useReservationPreview } from './reservation-preview';
import { useState } from 'react';
import { Choice } from './choice';
import { cancellationReasons, type CancellationReason, refundableAmount, assignmentLabel, lateCancellation } from './preview-data';
import { Label } from '@heroui/react/label';
import { Radio } from '@heroui/react/radio';
import { RadioGroup } from '@heroui/react/radio-group';
import { amountReceived, exceptionLabels, formatDate, type ReservationException, type StayAction, depositSummary, formatMoney, parseDepositAmount, remainingBalance, type Reservation } from './preview-data';
import { Field, StaffDialog, useDraft, Confirmation } from '../../components/dialogs/dialog';
import s from '../../components/dialogs/dialog.module.css';

import type { CheckoutPayment } from './workspace';

function referenceError(value: string) {
  if (!value.trim()) return 'Enter the payment reference.';
}

export function PaymentDialog({ reservation, onClose, onSave, refund = false }: {
  refund?: boolean;
  reservation: Reservation;
  onClose(): void;
  onSave(amount: number, reference: string): Promise<string | undefined>;
}) {
  const balance = refund ? refundableAmount(reservation) : remainingBalance(reservation) ?? 0;
  const due = depositSummary(reservation).due ?? 0;
  const title = refund ? 'Record refund' : due ? 'Record deposit' : 'Record payment';
  const { draft, update, form } = useDraft({ amount: (Math.min(due || balance, balance) / 100).toFixed(2), reference: '' });
  const amount = parseDepositAmount(draft.amount);
  const valid = amount !== undefined && amount > 0 && amount <= balance;
  return <StaffDialog icon="payments" title={title} subtitle={reservation.guest.name + ' · ' + reservation.reference}
    form={form} disabled={!valid} close={onClose} save={async () => valid ? onSave(amount, draft.reference.trim()) : 'Check the payment amount.'} action={title}>
    {refund && <p>Only record money already returned manually. This does not transfer funds.</p>}
    <div className={s.amounts}>
      {due > 0 && <div>Deposit due<strong>{formatMoney(due)}</strong></div>}
      <div>{refund ? 'Refundable' : 'Balance due'}<strong>{formatMoney(balance)}</strong></div>
    </div>
    <Field label="Amount (₱)" inputMode="decimal" validationBehavior="aria"
      validate={() => valid ? undefined : 'Enter a positive amount up to the balance, with at most two decimal places.'}
      value={draft.amount} set={amount => update({ amount })} />
    <Field label={refund ? 'Refund reference' : 'Payment reference'} validate={referenceError} placeholder="Receipt or transfer reference" value={draft.reference} set={reference => update({ reference })} />
    <div className={s.row} aria-live="polite">{refund ? 'Remaining refundable' : 'Balance after payment'}<strong>{valid ? formatMoney(balance - amount) : '—'}</strong></div>
  </StaffDialog>;
}

export function StayActionDialog({ reservation, action, onClose, onConfirm, canRecordPayment }: {
  reservation: Reservation;
  action: StayAction;
  canRecordPayment: boolean;
  onClose(): void;
  onConfirm(payment?: CheckoutPayment): Promise<string | undefined>;
}) {
  const rooms = useStore(useReservationPreview().workspace, state => state.rooms);
  const guest = reservation.guest.name + ' · ' + reservation.reference;
  const balance = remainingBalance(reservation) ?? 0;
  if (action === 'check-in') {
    return <Confirmation icon="arrival" title="Check in guest" subtitle={guest} action="Confirm check-in" close={onClose} save={() => onConfirm()}>
      <p>{reservation.units.map(line => assignmentLabel(line, rooms)).join(', ')}</p>
      <p>Record the guest’s arrival for the stay from {formatDate(reservation.arrival)} to {formatDate(reservation.departure)}?</p>
    </Confirmation>;
  }
  if (balance > 0 && canRecordPayment) {
    return <Checkout guest={guest} due={balance} onClose={onClose} onConfirm={onConfirm} />;
  }
  return <Confirmation icon="departure" title="Check out guest" subtitle={guest} close={onClose} save={() => onConfirm()}
    action={balance > 0 ? 'Check out with balance due' : 'Confirm checkout'}>
    {balance > 0 ? <>
      <div className={s.amounts}><div>Outstanding balance<strong>{formatMoney(balance)}</strong></div></div>
      <p>You don’t have permission to record a payment. Checking out will leave this balance unpaid.</p>
    </> : <p>The balance is paid in full. Confirm the guest’s departure?</p>}
  </Confirmation>;
}

function Checkout({ guest, due, onClose, onConfirm }: {
  guest: string; due: number; onClose(): void; onConfirm(payment?: CheckoutPayment): Promise<string | undefined>;
}) {
  const { draft, update, form } = useDraft({ choice: '', reference: '' });
  const settle = draft.choice === 'pay';
  const balance = formatMoney(due);
  return <StaffDialog icon="departure" title="Check out guest" subtitle={guest}
    form={form} close={onClose} disabled={!draft.choice}
    save={() => onConfirm(settle ? { amount: due, reference: draft.reference.trim() } : undefined)}
    action={settle ? 'Record payment and check out' : draft.choice ? 'Check out with balance due' : 'Confirm checkout'}>
    <div className={s.amounts}><div>Outstanding balance<strong>{balance}</strong></div></div>
    <RadioGroup aria-label="Payment at checkout" value={draft.choice} onChange={choice => update({ choice })}>
      {['pay', 'due'].map(id => <Radio key={id} value={id} className={s.radio}>
        <Radio.Content>
          <Radio.Control><Radio.Indicator /></Radio.Control>
          <Label>{id === 'pay' ? 'Record payment and check out' : 'Check out with balance due'}</Label>
        </Radio.Content>
      </Radio>)}
    </RadioGroup>
    {settle && <Field label="Payment reference" validate={referenceError} placeholder="Receipt or transfer reference" value={draft.reference} set={reference => update({ reference })} />}
    {draft.choice === 'due' && <p className={s.note}>The stay will end with {balance} still unpaid. No payment will be recorded.</p>}
  </StaffDialog>;
}

export function ReservationExceptionDialog({ reservation, action, onClose, onConfirm }: {
  reservation: Reservation;
  action: ReservationException;
  onClose(): void;
  onConfirm(reason?: CancellationReason): Promise<string | undefined>;
}) {
  const [reason, setReason] = useState('');
  const undo = action === 'undo-check-in';
  const received = amountReceived(reservation);
  return <Confirmation icon={undo ? 'arrival' : 'reservations'} title={exceptionLabels[action]}
    subtitle={reservation.guest.name + ' · ' + reservation.reference} close={onClose} save={() => onConfirm(cancellationReasons.find(item => item === reason))}
    action={exceptionLabels[action]} cancel="Back" danger={!undo}>
    {action === 'cancel' && <Choice label="Cancellation reason" value={reason || 'none'} set={setReason}
      options={{ none: 'Unspecified', ...Object.fromEntries(cancellationReasons.map(item => [item, item])) }} />}
    {action === 'cancel' && !reservation.terms && <p>No cancellation terms were saved. Confirming approves the exception.</p>}
    {action === 'cancel' && lateCancellation(reservation) && <p>This is a late cancellation. Confirming approves the exception.</p>}
    <p>{undo ? 'The guest will be marked Expected again.' : 'The reserved spaces will become available to book again.'}</p>
    {!undo && received > 0 && <p>The <strong>{formatMoney(received)}</strong> already received will stay on the payment record. Handle any refund separately.</p>}
  </Confirmation>;
}
