import type { Addon, Selection } from '../../../../supabase/functions/_shared/demo/commerce';
import { money } from '../lib/room-details';
import '../styles/manage.css';

export async function guestAction<T>(body: object): Promise<T> {
  const response = await fetch('/api/demo-checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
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
  const eligible = addons.filter((a) => !a.rooms.length || a.rooms.some((id) => rooms.includes(id)));
  const extras = value.extras ?? {};
  return (
    <div className="guest-fields">
      {eligible.map((a) => (
        <label key={a.id}>
          {a.name} · {money(a.amount)} per {a.basis.replace('-', ' per ')}
          <small>
            {a.description} · Limit {a.limit}
          </small>
          <input
            type="number"
            min="0"
            max={a.limit}
            value={extras[a.id] ?? 0}
            onChange={(e) => {
              const next = { ...extras };
              if (+e.target.value) next[a.id] = +e.target.value;
              else delete next[a.id];
              set({ ...value, extras: next });
            }}
          />
        </label>
      ))}
      {Object.keys(extras).some((id) => !eligible.some((a) => a.id === id)) && (
        <button type="button" onClick={() => set({ ...value, extras: {} })}>
          Clear unavailable extras
        </button>
      )}
      <label>
        Promotion code
        <input
          maxLength={32}
          placeholder="Optional"
          value={value.code ?? ''}
          onChange={(e) => set({ ...value, code: e.target.value.toUpperCase() })}
        />
      </label>
    </div>
  );
}
