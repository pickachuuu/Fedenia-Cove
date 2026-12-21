import { Button } from '@heroui/react/button';
import { Checkbox } from '@heroui/react/checkbox';
import { Label } from '@heroui/react/label';
import { useState } from 'react';
import { categoryId, type Category, rateSuffix, type Rate, formatMoney, type AccommodationId, type AccommodationType, type Stay } from './preview-data';
import { Field } from '../../components/dialogs/dialog';
import { Choice } from './choice';
import s from '../../components/dialogs/dialog.module.css';

export type AccommodationOption = {
  type: AccommodationType;
  rate?: Rate;
  name: string;
  quantity: number;
  available: number | null;
};

export function ReservationAccommodationPicker({ categories, options, stay, selection, onChangeQuantity }: {
  categories: Category[];
  options: AccommodationOption[];
  stay: Stay | null;
  selection: string;
  onChangeQuantity(id: AccommodationId, delta: number, available: number | null): void;
}) {
  const roomTypes = [{ id: 'all', label: 'All categories' }, ...categories
    .filter(item => options.some(option => categoryId(option.type) === item.id))
    .map(item => ({ id: item.id, label: item.name }))];
  const [search, setSearch] = useState('');
  const [roomType, setRoomType] = useState('all');
  const [availableOnly, setAvailableOnly] = useState(false);
  const words = search.trim().toLowerCase().split(/\s+/);
  const matchingOptions = options.filter(({ type, name, available }) => {
    const searchableName = `${name} ${type.name}`.toLowerCase();
    return (roomType === 'all' || categoryId(type) === roomType)
      && (!availableOnly || !stay || (available ?? 0) > 0)
      && words.every((word) => searchableName.includes(word));
  });

  return <>
    <div className={s.row}><h3>Choose units</h3><span className={s.note} aria-live="polite">{selection}</span></div>
    <div className={s.pair}>
      <Field label="Search spaces" value={search} set={setSearch} placeholder="Search by name" />
      <Choice label="Category" popoverClassName={s.choiceMenu} value={roomType} set={setRoomType}
        options={Object.fromEntries(roomTypes.map(item => [item.id, item.label]))} />
    </div>
    <Checkbox isSelected={availableOnly} onChange={setAvailableOnly}>
      <Checkbox.Content>
        <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
        <Label>Available only</Label>
      </Checkbox.Content>
    </Checkbox>
    {!matchingOptions.length && <p role="status">No matching units.</p>}
    <ul className={s.units} aria-label="Inventory options">
      {matchingOptions.map(({ type, rate, name, available, quantity }) => (
        <li key={type.id}>
          <div><strong>{name}</strong><p className={s.note}>
            {rate ? 'Base ' + formatMoney(rate.price) + ' / ' + rateSuffix(rate) : 'Original rate'} · {type.occupancy} guests · {available} available
            {rate?.kind === 'overnight' && (type.minimumNights ?? 1) > 1 && ' · ' + type.minimumNights + ' nights minimum'}
            {rate?.kind === 'hourly' && ' · ' + rate.hours + ' h minimum'}
          </p></div>
          <div className={s.quantity}>
            <Button type="button" variant="outline" size="sm" isIconOnly aria-label={'Remove ' + name} isDisabled={!quantity}
              onPress={() => onChangeQuantity(type.id, -1, available)}>−</Button>
            {quantity}
            <Button type="button" variant="outline" size="sm" isIconOnly aria-label={'Add ' + name} isDisabled={quantity >= (available ?? 0)}
              onPress={() => onChangeQuantity(type.id, 1, available)}>+</Button>
          </div>
        </li>
      ))}
    </ul>
  </>;
}
