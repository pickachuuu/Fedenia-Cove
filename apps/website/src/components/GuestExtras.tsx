import QuantityStepper from './QuantityStepper';
import { isActivity, type Addon, type Selection } from '../../../../supabase/functions/_shared/demo/commerce';
import { money } from '../lib/room-details';
import '../styles/manage.css';

export async function guestAction<T>(body: Record<string, unknown>): Promise<T> {
  let response: Response;
  let result;
  try {
    response = await fetch('/api/demo-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
    result = await response.json();
  } catch {
    throw new Error(body.action === 'pay-change'
      ? 'We couldn’t verify your payment. Reconnect and refresh your booking before trying again.'
      : 'We couldn’t reach the booking service. Check your connection and try again.');
  }
  if (!response.ok) throw Error(result.error ?? 'Please try again.');
  return result;
}

export function GuestExtras({
  addons,
  rooms,
  value,
  set,
}: {
  addons: Addon[];
  rooms: string[];
  value: Selection;
  set(next: Selection): void;
}) {
  const eligible = addons.filter((a) => !isActivity(a) && (!a.rooms.length || a.rooms.some((id) => rooms.includes(id))));
  const extras = value.extras ?? {};
  const unavailable = addons.filter(a => !isActivity(a) && extras[a.id] && !eligible.includes(a));
  if (!eligible.length && !unavailable.length) return null;
  return (
    <div className="guest-extras">
      {eligible.map((a) => (
        <div className="extra-item" key={a.id}>
          <div>
            <strong>{a.name}</strong>
            {a.description && <small>{a.description}</small>}
            <small>{money(a.amount)} per {a.basis.replace('-', ' per ')} · Max {a.limit}</small>
          </div>
          <div className="room-controls">
            <QuantityStepper name={a.name} count={extras[a.id] ?? 0} limit={a.limit}
              onChange={(_, quantity) => {
                const next = { ...extras };
                if (quantity) next[a.id] = quantity;
                else delete next[a.id];
                set({ ...value, extras: next });
              }}
            />
          </div>
        </div>
      ))}
      {unavailable.length > 0 && (
        <button type="button" onClick={() => {
          const next = { ...extras };
          for (const item of unavailable) delete next[item.id];
          set({ ...value, extras: next });
        }}>
          Clear unavailable extras
        </button>
      )}
    </div>
  );
}

export function PromoCode({ value, set, group }: { value: Selection; set(value: Selection): void; group?: string }) {
  return (
    <label className="promo-code">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M3 3h9l9 9-9 9-9-9Z" />
        <circle cx="8" cy="8" r="1.5" />
      </svg>
      <span>Promotion code{group && ' · ' + group}</span>
      <input
        maxLength={32}
        placeholder="Enter code" autoComplete="off" spellCheck={false}
        value={value.code ?? ''}
        onChange={(e) => set({ ...value, code: e.target.value.toUpperCase() })}
      />
    </label>
  );
}
