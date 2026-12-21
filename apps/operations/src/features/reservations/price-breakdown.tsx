import { formatMoney, formatDate, termsText, type Reservation } from './preview-data';

export function PriceBreakdown({ quote, collapsed = false }: {
  quote: Pick<Reservation, 'terms' | 'adjustments' | 'charges' | 'wholeResort'>; collapsed?: boolean;
}) {
  if (!quote.terms && !quote.adjustments?.length) return null;
  return <details open={!collapsed} className="text-sm">
    <summary className="cursor-pointer font-medium">{quote.terms ? 'Pricing and terms · v' + quote.terms.version : 'Pricing'}</summary>
    <div className="grid gap-2 py-2">
      {quote.charges?.map(({ date, name, price, percent, hours, quantity }, i) => <div key={i}>
        <p>{formatDate(date)} · {name}{percent !== 0 && ' · ' + (percent > 0 ? '+' : '') + percent + '%'}</p>
        <p>{quantity} × {formatMoney(price)}{hours > 1 && ' × ' + hours + ' hours'} = {formatMoney(price * quantity * hours)}</p>
      </div>)}
      {quote.adjustments?.map((item,i)=><p key={i}>{item.label} · {item.quantity} × {formatMoney(item.amount)} = {formatMoney(item.total)}</p>)}
      {quote.terms && <p>{termsText(quote.terms, quote.wholeResort)}</p>}
    </div>
  </details>;
}
