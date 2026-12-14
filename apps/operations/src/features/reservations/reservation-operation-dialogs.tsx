import { AlertDialog } from '@heroui/react/alert-dialog';
import { Button } from '@heroui/react/button';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { Modal } from '@heroui/react/modal';
import { TextField } from '@heroui/react/textfield';
import { useId, useState, type FormEvent } from 'react';
import { amountReceived, depositSummary, exceptionLabels, formatMoney, parseDepositAmount, remainingBalance, type Reservation, type ReservationException, type StayAction } from './preview-data';
import styles from './reservation-dialog.module.css';
import type { CheckoutPayment } from './workspace';

export function PaymentDialog({ reservation, onClose, onSave }: {
  reservation: Reservation;
  onClose(): void;
  onSave(amount: number, reference: string): Promise<string | undefined>;
}) {
  const descriptionId = useId();
  const [error, setError] = useState('');
  const balance = remainingBalance(reservation) ?? 0;
  const depositDue = depositSummary(reservation).due ?? 0;
  const heading = depositDue > 0 ? 'Record deposit' : 'Record payment';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const amount = parseDepositAmount(String(data.get('amount') ?? '').trim());
    if (amount === undefined || amount <= 0) {
      setError('Enter a positive amount with up to two decimal places.');
      return;
    }

    setError(await onSave(amount, String(data.get('reference') ?? '')) ?? '');
  }

  return (
    <Modal.Backdrop isOpen isDismissable={false} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Modal.Container size="sm" placement="center" scroll="inside">
        <Modal.Dialog aria-describedby={descriptionId} className={styles.dialog}>
          <Form className={styles.form} onSubmit={submit}>
            <Modal.Header className={styles.header}>
              <Modal.Heading>{heading}</Modal.Heading>
              <p id={descriptionId} className="text-sm text-muted">{reservation.guest.name} · {reservation.reference}</p>
            </Modal.Header>
            <Modal.Body className={styles.fields}>
              <dl className={styles.operationAmounts}>
                {depositDue > 0 ? <div><dt>Deposit due</dt><dd>{formatMoney(depositDue)}</dd></div> : null}
                <div><dt>Balance due</dt><dd>{formatMoney(balance)}</dd></div>
              </dl>
              <TextField name="amount" isRequired defaultValue={(Math.min(depositDue || balance, balance) / 100).toFixed(2)}>
                <Label>Amount (₱)</Label>
                <Input inputMode="decimal" />
              </TextField>
              <TextField name="reference" isRequired>
                <Label>Payment reference</Label>
                <Input placeholder="Receipt or transfer reference" autoComplete="off" />
              </TextField>
              {error ? <p role="alert" className="text-danger">{error}</p> : null}
            </Modal.Body>
            <Modal.Footer>
              <Button type="button" variant="secondary" onPress={onClose}>Cancel</Button>
              <Button type="submit">{heading}</Button>
            </Modal.Footer>
          </Form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export function StayActionDialog({ reservation, action, onClose, onConfirm, canRecordPayment }: {
  reservation: Reservation;
  action: StayAction;
  canRecordPayment: boolean;
  onClose(): void;
  onConfirm(payment?: CheckoutPayment): Promise<string | undefined>;
}) {
  const descriptionId = useId();
  const paymentForm = useId();
  const [error, setError] = useState('');
  const checkingIn = action === 'check-in';
  const balance = remainingBalance(reservation) ?? 0;
  const canSettle = canRecordPayment && !checkingIn && balance > 0;

  async function settleAndCheckOut(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reference = String(new FormData(event.currentTarget).get('reference') ?? '');
    setError(await onConfirm({ amount: balance, reference }) ?? '');
  }

  return (
    <AlertDialog.Backdrop isOpen onOpenChange={(open) => { if (!open) onClose(); }}>
      <AlertDialog.Container size="sm" placement="center">
        <AlertDialog.Dialog aria-describedby={descriptionId}>
          <AlertDialog.Header><AlertDialog.Heading>{checkingIn ? 'Check in guest' : 'Check out guest'}</AlertDialog.Heading></AlertDialog.Header>
          <AlertDialog.Body>
            <p id={descriptionId}>
              {checkingIn ? 'Record the arrival of' : 'Record the departure of'} {reservation.guest.name} ({reservation.reference}).
              {!checkingIn && balance > 0 ? ` ${formatMoney(balance)} remains due.` : null}
            </p>
            {canSettle ? (
              <Form id={paymentForm} className="mt-3" onSubmit={settleAndCheckOut}>
                <TextField name="reference" isRequired>
                  <Label>Payment reference</Label>
                  <Input placeholder="Receipt or transfer reference" autoComplete="off" />
                </TextField>
              </Form>
            ) : null}
            {error ? <p role="alert" className="text-danger">{error}</p> : null}
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button variant="secondary" onPress={onClose} autoFocus>Cancel</Button>
            {canSettle ? (
              <>
                <Button variant="outline" onPress={async () => setError(await onConfirm() ?? '')}>Check out with balance due</Button>
                <Button type="submit" form={paymentForm}>Record payment and check out</Button>
              </>
            ) : (
              <Button onPress={async () => setError(await onConfirm() ?? '')}>
                {checkingIn ? 'Confirm check-in' : balance > 0 ? 'Check out with balance due' : 'Confirm checkout'}
              </Button>
            )}
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}

export function ReservationExceptionDialog({ reservation, action, onClose, onConfirm }: {
  reservation: Reservation;
  action: ReservationException;
  onClose(): void;
  onConfirm(): Promise<string | undefined>;
}) {
  const descriptionId = useId();
  const [error, setError] = useState('');
  const label = exceptionLabels[action];
  const undo = action === 'undo-check-in';
  const received = amountReceived(reservation);

  return (
    <AlertDialog.Backdrop isOpen onOpenChange={(open) => { if (!open) onClose(); }}>
      <AlertDialog.Container size="sm" placement="center">
        <AlertDialog.Dialog aria-describedby={descriptionId}>
          <AlertDialog.Header><AlertDialog.Heading>{label}</AlertDialog.Heading></AlertDialog.Header>
          <AlertDialog.Body>
            <p id={descriptionId}>
              {reservation.guest.name} ({reservation.reference}). {undo ? 'Their stay will be marked Expected again.' : 'Their rooms will return to availability.'}
              {!undo && received > 0 ? ` The ${formatMoney(received)} already received will stay on the payment record. Any refund is handled separately.` : null}
            </p>
            {error ? <p role="alert" className="text-danger">{error}</p> : null}
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button variant="secondary" onPress={onClose} autoFocus>Back</Button>
            <Button variant={undo ? 'primary' : 'danger'} onPress={async () => setError(await onConfirm() ?? '')}>{label}</Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
