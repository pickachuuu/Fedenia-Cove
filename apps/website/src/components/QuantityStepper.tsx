import '../styles/quantity.css';

type Props = {
  name: string;
  count: number;
  limit: number;
  minimum?: number;
  dayVisit?: boolean;
  onChange: (button: HTMLButtonElement, next: number) => void;
};

export default function QuantityStepper({ name, count, minimum = 0, limit, onChange }: Props) {
  return (
    <div className="stepper" role="group" aria-label={`${name} quantity`}>
      <button type="button" aria-label={`Remove one ${name}`} disabled={count <= minimum}
        onClick={event => onChange(event.currentTarget, count - 1)} />
      <span aria-live="polite" aria-atomic="true"><strong key={count}>{count}</strong></span>
      <button type="button" aria-label={`Add one ${name}`} disabled={count >= limit}
        onClick={event => onChange(event.currentTarget, count + 1)} />
    </div>
  );
}

export function RoomQuantity({ name, count, limit, onChange, dayVisit }: Props) {
  if (count) return <QuantityStepper name={name} count={count} limit={limit} onChange={onChange} />;
  const label = dayVisit ? 'Add to visit' : 'Add to stay';
  return (
    <button type="button" className="room-action" disabled={!limit}
      aria-label={limit ? `${label}, ${name}` : `Sold out, ${name}`}
      onClick={event => onChange(event.currentTarget, 1)}>
      {limit ? label : 'Sold out'}
    </button>
  );
}
