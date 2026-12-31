export type Refund = {
  id: string;
  amount: number;
  reason: string;
  updated_at: string;
  status: 'processing' | 'succeeded' | 'failed';
  allocations: Record<string, number> | null;
  applied_at: string | null;
  actor_id?: string;
};
export type Charge = {
  id: string;
  session_id: string;
  reference: string | null;
  paid_at: string;
  amount: number;
  currency: string;
  method: string;
  credited: boolean;
  fee?: number | null;
  net?: number | null;
  allocations: Record<string, number>;
  refunds: Refund[];
  reason: string | null;
  closed_at: string | null;
  outcome: string | null;
  actor_id?: string;
};
export type PaymentReport = {
  admin: boolean;
  payments: Charge[];
  backlog: number;
  unresolved: {
    reference: string;
    state: string;
    amount: number;
    deadline: string;
    session: string | null;
    failures: number;
  }[];
  settlement?: { reference: string; amount: number; recorded_at: string } | null;
};
export type PaymentAction =
  | { op: 'report' }
  | { op: 'resolve'; id: string; outcome: string }
  | { op: 'allocate'; id: string; allocations: Record<string, number> }
  | { op: 'verify'; id: string }
  | { op: 'settle'; reference: string; amount: number };
