import { offlineDepositMessage, offlinePaymentMessage, sampleLoadedMessage, type Activity, type Reservation } from './preview-data';

type Deposit = Reservation['deposits'][number];

export type HistoryEntry = Omit<Activity, 'actor'> & {
  key: string;
  actor?: string;
  deposit?: Deposit;
};

export function reservationHistory({ activity, deposits, reference, requests }: Reservation): HistoryEntry[] {
  const history: HistoryEntry[] = [];
  const depositsByTime = new Map<string, Deposit[]>();
  for (const deposit of deposits) {
    // Separate simulated receipts before matching desk events by timestamp.
    const receipt = deposit.paymentReference;
    const checkout = receipt === `SIM-${reference}`;
    if (checkout || requests?.some(request => request.payment && !request.desk && receipt === `SIM-CHANGE-${request.payment.id}`)) {
      const message = checkout ? 'Simulated website payment' : 'Simulated booking change payment';
      history.push({ key: `deposit-${receipt}`, message, at: deposit.at, deposit });
      continue;
    }
    const matching = depositsByTime.get(deposit.at);
    if (matching) matching.push(deposit);
    else depositsByTime.set(deposit.at, [deposit]);
  }

  for (const [index, event] of activity.entries()) {
    if (event.message === sampleLoadedMessage) continue;

    // The preview store timestamps a payment and its activity entry together.
    const isPayment = event.message === offlineDepositMessage || event.message === offlinePaymentMessage;
    const deposit = isPayment ? depositsByTime.get(event.at)?.shift() : undefined;
    history.push({
      ...event,
      deposit,
      key: deposit ? `deposit-${deposit.paymentReference}` : `activity-${event.at}-${index}`,
    });
  }

  for (const matching of depositsByTime.values()) {
    for (const deposit of matching) {
      history.push({ key: `deposit-${deposit.paymentReference}`, message: offlineDepositMessage, at: deposit.at, deposit });
    }
  }

  return history.sort((first, second) => Date.parse(second.at) - Date.parse(first.at));
}
