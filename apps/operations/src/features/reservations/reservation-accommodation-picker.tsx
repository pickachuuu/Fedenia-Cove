import { Button } from '@heroui/react/button';
import { ButtonGroup } from '@heroui/react/button-group';
import { Checkbox } from '@heroui/react/checkbox';
import { Drawer } from '@heroui/react/drawer';
import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { SearchField } from '@heroui/react/search-field';
import { Select } from '@heroui/react/select';
import { useRef, useState } from 'react';
import { nights, duration, rateSuffix, scheduleLabel, type Rate, formatDate, formatMoney, type AccommodationId, type AccommodationType, type Stay } from './preview-data';
import styles from './reservation-stay.module.css';

const roomTypes = [
  { id: 'all', label: 'All room types' },
  { id: 'room', label: 'Rooms' },
  { id: 'cottage', label: 'Cottages' },
  { id: 'villa', label: 'Villas' },
];

function roomTypeOf(id: AccommodationId) {
  if (id === 'villa' || id.startsWith('villa-')) return 'villa';
  return id.startsWith('cottage-') ? 'cottage' : 'room';
}

export type AccommodationOption = {
  type: AccommodationType;
  rate?: Rate;
  name: string;
  quantity: number;
  available: number | null;
};

export function ReservationAccommodationPicker({ options, stay, selection, onChangeQuantity }: {
  options: AccommodationOption[];
  stay: Stay | null;
  selection: string;
  onChangeQuantity(id: AccommodationId, delta: number, available: number | null): void;
}) {
  const listBody = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');
  const [roomType, setRoomType] = useState('all');
  const [availableOnly, setAvailableOnly] = useState(false);
  const words = search.trim().toLowerCase().split(/\s+/);
  const matchingOptions = options.filter(({ type, name, available }) => {
    const searchableName = `${name} ${type.name}`.toLowerCase();
    return (roomType === 'all' || roomTypeOf(type.id) === roomType)
      && (!availableOnly || !stay || (available ?? 0) > 0)
      && words.every((word) => searchableName.includes(word));
  });

  function resetScroll() {
    if (listBody.current) listBody.current.scrollTop = 0;
  }

  function changeSearch(value: string) {
    setSearch(value);
    resetScroll();
  }

  return (
    <Drawer>
      <Button type="button" size="sm" variant="outline">Choose rooms</Button>
      <Drawer.Backdrop variant="transparent">
        <Drawer.Content placement="right">
          <Drawer.Dialog className={styles.pickerPanel}>
            <Drawer.Header className={styles.pickerHeader}>
              <Drawer.Heading>Choose rooms</Drawer.Heading>
              <p>{stay ? `${formatDate(stay.arrival)} – ${formatDate(stay.departure)} · ${scheduleLabel(stay)}` : 'Choose stay dates to see which rooms are available.'}</p>
              <SearchField fullWidth value={search} onChange={changeSearch} onSubmit={changeSearch}>
                <Label className="sr-only">Search accommodation</Label>
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input placeholder="Search accommodation" />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
              <div className={styles.pickerFilters}>
                <Select value={roomType} onChange={(key) => {
                  setRoomType(String(key ?? 'all'));
                  resetScroll();
                }}>
                  <Label className="sr-only">Room type</Label>
                  <Select.Trigger>
                    <Select.Value />
                    <Select.Indicator />
                  </Select.Trigger>
                  <Select.Popover>
                    <ListBox items={roomTypes}>
                      {({ id, label }) => <ListBox.Item id={id}>{label}<ListBox.ItemIndicator /></ListBox.Item>}
                    </ListBox>
                  </Select.Popover>
                </Select>
                <Checkbox isSelected={availableOnly && !!stay} isDisabled={!stay} onChange={(value) => {
                  setAvailableOnly(value);
                  resetScroll();
                }}>
                  <Checkbox.Content>
                    <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                    <Label>Available only</Label>
                  </Checkbox.Content>
                </Checkbox>
              </div>
            </Drawer.Header>
            <Drawer.Body className={styles.pickerBody} ref={listBody}>
              {matchingOptions.length === 0 ? (
                <p role="status" className={styles.noMatches}>No matching accommodation.</p>
              ) : (
                <ul className={styles.options} aria-label="Room options" role="list">
                  {matchingOptions.map(({ type, rate, name, available, quantity }) => (
                    <li key={type.id} className={styles.option} data-selected={quantity > 0 || undefined}>
                      <div className={styles.optionDetails}>
                        <span className={styles.optionName}>{name}</span>
                        <span className={styles.optionMeta}>
                          Sleeps {type.occupancy} · {rate ? formatMoney(rate.price) + ' / ' + rateSuffix(rate) : 'Original rate'}
                          {rate?.kind === 'overnight' && (type.minimumNights ?? 1) > 1 && ' · ' + type.minimumNights + ' nights minimum'}
                          {rate?.kind === 'hourly' && ' · ' + rate.hours + ' h minimum'}
                        </span>
                        {available !== null ? (
                          <span className={styles.availability} data-unavailable={quantity > available || undefined}>
                            {available ? `${available} available` : rate?.kind === 'overnight' && stay && nights(stay) < (type.minimumNights ?? 1)
                              ? 'Extend the stay' : rate?.kind === 'hourly' && stay && duration(stay) < rate.hours
                              ? 'Increase the visit length' : 'Sold out'}
                          </span>
                        ) : null}
                      </div>
                      <ButtonGroup aria-label={`${name} quantity`} size="sm" variant="ghost" className={styles.stepper}>
                        <Button type="button" isIconOnly aria-label={`Remove one ${name}`} isDisabled={quantity === 0}
                          onPress={() => onChangeQuantity(type.id, -1, available)}>
                          <span aria-hidden="true">−</span>
                        </Button>
                        <span className={styles.quantity}>{quantity}</span>
                        <Button type="button" isIconOnly aria-label={`Add one ${name}`} isDisabled={available === null || quantity >= available}
                          onPress={() => onChangeQuantity(type.id, 1, available)}>
                          <span aria-hidden="true">+</span>
                        </Button>
                      </ButtonGroup>
                    </li>
                  ))}
                </ul>
              )}
            </Drawer.Body>
            <Drawer.Footer className={styles.pickerFooter}>
              <p className={styles.summaryHeading} aria-live="polite">{selection}</p>
              <Button type="button" slot="close">Done</Button>
            </Drawer.Footer>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}
