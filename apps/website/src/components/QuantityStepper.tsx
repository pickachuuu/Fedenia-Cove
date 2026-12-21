import '../styles/quantity.css';

type Props = {
  name: string;
  count: number;
  limit: number;
  onChange: (button: HTMLButtonElement, next: number) => void;
};

export default function QuantityStepper({ name, count, limit, onChange }: Props) {
  return (
    <div className="stepper" role="group" aria-label={`${name} quantity`}>
      <button type="button" aria-label={`Remove one ${name}`} disabled={!count}
        onClick={event => onChange(event.currentTarget, count - 1)} />
      <span aria-live="polite" aria-atomic="true"><strong key={count}>{count}</strong></span>
      <button type="button" aria-label={`Add one ${name}`} disabled={count >= limit}
        onClick={event => onChange(event.currentTarget, count + 1)} />
    </div>
  );
}
