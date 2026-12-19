'use client';

import { Autocomplete } from '@heroui/react/autocomplete';
import { Button } from '@heroui/react/button';
import { Calendar } from '@heroui/react/calendar';
import { Header } from '@heroui/react/header';
import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { Popover } from '@heroui/react/popover';
import { useFilter } from '@heroui/react/rac';
import { SearchField } from '@heroui/react/search-field';
import { parseDate } from '@internationalized/date';
import { useStore } from 'zustand';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { useState } from 'react';
import { addDays, formatDate, isClosedBooking, type Reservation } from '../../../features/reservations/preview-data';
import { accommodationFilters, allAccommodations, categoryFilters, daysInWeek } from './availability-data';
import styles from './calendar-layout.module.css';

const weekFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function WeekArrow({ next = false }: { next?: boolean }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={next ? 'm6 4 4 4-4 4' : 'm10 4-4 4 4 4'} />
    </svg>
  );
}

function DatePicker({ date, daily, onChange }: { daily: boolean; date: string; onChange: (date: string) => void }) {
  const [isOpen, setOpen] = useState(false);
  const weekEnd = addDays(date, daysInWeek - 1);
  const period = daily ? 'day' : 'week';
  const label = daily ? new Date(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    : weekFormat.formatRange(new Date(date), new Date(weekEnd)).replace(/[\u00a0\u2009\u202f]/g, ' ');

  return (
    <>
      <Popover isOpen={isOpen} onOpenChange={setOpen}>
        <Button variant="outline" size="sm" className={styles.weekPicker} aria-label={`Choose ${period}, ${label}`}>
          {label}
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4 6 4 4 4-4" />
          </svg>
        </Button>
        <Popover.Content placement="bottom start">
          <Popover.Dialog aria-label={`Jump to ${period}`}>
            <Calendar aria-label={daily ? 'Choose a day' : 'Choose a date to jump to its week'} value={parseDate(date)} firstDayOfWeek="mon"
              onChange={(date) => {
                onChange(date.toString());
                setOpen(false);
              }}>
              <Calendar.Header>
                <Calendar.YearPickerTrigger>
                  <Calendar.YearPickerTriggerHeading />
                  <Calendar.YearPickerTriggerIndicator />
                </Calendar.YearPickerTrigger>
                <Calendar.NavButton slot="previous" />
                <Calendar.NavButton slot="next" />
              </Calendar.Header>
              <Calendar.Grid>
                <Calendar.GridHeader>{(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
                <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
              </Calendar.Grid>
              <Calendar.YearPickerGrid>
                <Calendar.YearPickerGridBody>{({ year }) => <Calendar.YearPickerCell year={year} />}</Calendar.YearPickerGridBody>
              </Calendar.YearPickerGrid>
            </Calendar>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
      <span className="sr-only" aria-live="polite">Showing {daily ? label : 'week of ' + label}</span>
    </>
  );
}

function AccommodationFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { workspace } = useReservationPreview();
  const policy = useStore(workspace, state => state.policy);
  const rooms = useStore(workspace, (state) => state.rooms);
  const { contains } = useFilter({ sensitivity: 'base' });

  return (
    <Autocomplete allowsEmptyCollection className={styles.filter} value={value}
      onChange={(key) => onChange(String(key ?? allAccommodations.id))}>
      <Label className="sr-only">Filter by accommodation</Label>
      <Autocomplete.Trigger className={styles.filterTrigger}>
        <Autocomplete.Value className={styles.filterValue} />
        <Autocomplete.Indicator />
      </Autocomplete.Trigger>
      <Autocomplete.Popover placement="bottom end" className={styles.filterPopover}>
        <Autocomplete.Filter filter={contains}>
          <SearchField aria-label="Search spaces" variant="secondary" fullWidth>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Search spaces" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <ListBox className={styles.filterOptions} renderEmptyState={() => <p className={styles.filterEmpty}>No matching items</p>}>
            <ListBox.Item id={allAccommodations.id} textValue={allAccommodations.label}>
              {allAccommodations.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
            <ListBox.Section>
              <Header>Categories</Header>
              {categoryFilters(policy, rooms).map(({ id, label }) => (
                <ListBox.Item key={id} id={id} textValue={label}>
                  {label}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox.Section>
            <ListBox.Section>
              <Header>Spaces</Header>
              {accommodationFilters(rooms).map(({ id, label }) => (
                <ListBox.Item key={id} id={id} textValue={label}>
                  {label}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox.Section>
          </ListBox>
        </Autocomplete.Filter>
      </Autocomplete.Popover>
    </Autocomplete>
  );
}

type BookingLookup = { reservations: Reservation[]; onSelect(reference: string): void };

function BookingFinder({ reservations, onSelect }: BookingLookup) {
  const [query, setQuery] = useState('');
  const { contains } = useFilter({ sensitivity: 'base' });
  const search = query.trim();
  const matches = reservations.filter(({ guest, reference, status }) => !isClosedBooking(status) &&
    (contains(guest.name, search) || contains(reference, search)))
    .sort((first, second) => first.arrival.localeCompare(second.arrival) || first.reference.localeCompare(second.reference));

  return (
    <Autocomplete allowsEmptyCollection className={styles.bookingFinder} placeholder="Find booking" value={null}
      onChange={(key) => { if (typeof key === 'string') onSelect(key); }}>
      <Label className="sr-only">Find booking</Label>
      <Autocomplete.Trigger className={styles.filterTrigger}>
        <Autocomplete.Value />
        <Autocomplete.Indicator />
      </Autocomplete.Trigger>
      <Autocomplete.Popover placement="bottom end" className={styles.bookingFinderPopover}>
        <Autocomplete.Filter inputValue={query} onInputChange={setQuery}>
          <SearchField aria-label="Search guest name or booking reference" variant="secondary" fullWidth autoFocus>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Guest name or reference" />
              <SearchField.ClearButton />
            </SearchField.Group>
          </SearchField>
          <ListBox className={styles.filterOptions} items={matches}
            renderEmptyState={() => <p className={styles.filterEmpty}>No matching stays on the calendar.</p>}>
            {({ guest, reference, arrival, departure }) => (
              <ListBox.Item id={reference} textValue={`${guest.name}, ${reference}, ${formatDate(arrival)} to ${formatDate(departure)}`}>
                <div className={styles.bookingResult}>
                  <span>{guest.name}</span>
                  <span className={styles.bookingResultDetails}>{formatDate(arrival)} to {formatDate(departure)} · {reference}</span>
                </div>
              </ListBox.Item>
            )}
          </ListBox>
        </Autocomplete.Filter>
      </Autocomplete.Popover>
    </Autocomplete>
  );
}

export function CalendarControls({ day, weekStart, propertyDate, accommodation, onDateChange, onAccommodationChange, bookingLookup }: {
  day?: string;
  weekStart: string;
  propertyDate: string;
  accommodation: string;
  onDateChange: (date: string, daily: boolean) => void;
  onAccommodationChange: (value: string) => void;
  bookingLookup?: BookingLookup;
}) {
  const daily = !!day;
  const date = day ?? weekStart;
  const period = daily ? 'day' : 'week';
  const step = daily ? 1 : daysInWeek;
  const defaultDay = propertyDate >= weekStart && propertyDate < addDays(weekStart, daysInWeek) ? propertyDate : weekStart;
  return (
    <div className={styles.controls} role="group" aria-label="Calendar controls">
      <div className={styles.navigation} role="group" aria-label="Calendar navigation">
        <div className={styles.weekControls}>
          <Button variant="outline" size="sm" isIconOnly aria-label={`Previous ${period}`} onPress={() => onDateChange(addDays(date, -step), daily)}>
            <WeekArrow />
          </Button>
          <DatePicker date={date} daily={daily} onChange={value => onDateChange(value, daily)} />
          <Button variant="outline" size="sm" isIconOnly aria-label={`Next ${period}`} onPress={() => onDateChange(addDays(date, step), daily)}>
            <WeekArrow next />
          </Button>
        </div>
        <Button variant="outline" size="sm" onPress={() => onDateChange(propertyDate, daily)}>Today</Button>
        <div className={styles.period} role="group" aria-label="Calendar view">
          <Button size="sm" variant={daily ? 'primary' : 'outline'} aria-pressed={daily} onPress={() => onDateChange(day ?? defaultDay, true)}>Day</Button>
          <Button size="sm" variant={daily ? 'outline' : 'primary'} aria-pressed={!daily} onPress={() => onDateChange(date, false)}>Week</Button>
        </div>
      </div>
      <div className={styles.filters}>
        {bookingLookup ? <BookingFinder {...bookingLookup} /> : null}
        <AccommodationFilter value={accommodation} onChange={onAccommodationChange} />
      </div>
    </div>
  );
}
