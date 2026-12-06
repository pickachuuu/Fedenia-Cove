'use client';

import { Button } from '@heroui/react/button';
import { Calendar } from '@heroui/react/calendar';
import { DateField } from '@heroui/react/date-field';
import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { Popover } from '@heroui/react/popover';
import { SearchField } from '@heroui/react/search-field';
import { Select } from '@heroui/react/select';
import { type CalendarDate, parseDate } from '@internationalized/date';
import { useRef, useState } from 'react';
import { bookingLabels, formatDate } from '../../../features/reservations/preview-data';
import styles from './reservations-layout.module.css';

const depositLabels = { due: 'Due', received: 'Received' };

export type ReservationFilterValues = {
  search: string;
  bookingStatus: string;
  depositStatus: string;
  stayDate: CalendarDate | null;
};

export const emptyFilters: ReservationFilterValues = {
  search: '', bookingStatus: 'all', depositStatus: 'all', stayDate: null,
};

function StatusFilter({ label, shortLabel, options, value, onChange }: {
  label: string;
  shortLabel: string;
  options: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  const isFiltered = value !== 'all';

  return (
    <Select className={styles.filter} value={value} onChange={(key) => onChange(String(key ?? 'all'))}>
      <Label className="sr-only">{label}</Label>
      <Select.Trigger className={styles.filterButton} data-filtered={isFiltered || undefined}>
        <Select.Value className={styles.filterValue}>
          {({ defaultChildren }) => isFiltered ? defaultChildren : (
            <>
              <span className={styles.filterLabel}>{label}</span>
              <span className={styles.shortFilterLabel}>{shortLabel}</span>
            </>
          )}
        </Select.Value>
        <Select.Indicator className={styles.filterIndicator} />
      </Select.Trigger>
      <Select.Popover placement="bottom start">
        <ListBox>
          <ListBox.Item id="all" textValue="All">
            All
            <ListBox.ItemIndicator />
          </ListBox.Item>
          {Object.entries(options).map(([id, name]) => (
            <ListBox.Item key={id} id={id} textValue={name}>
              {name}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

function StayDateFilter({ value, onChange, propertyDate }: {
  value: CalendarDate | null;
  onChange: (date: CalendarDate | null) => void;
  propertyDate: string;
}) {
  const [isOpen, setOpen] = useState(false);
  const defaultDate = parseDate(propertyDate);

  return (
    <Popover isOpen={isOpen} onOpenChange={setOpen}>
      <Button variant="outline" className={styles.filterButton} data-filtered={value !== null || undefined}
        aria-label={value ? `Stay date: ${formatDate(value.toString())}` : 'Stay date'}>
        <svg aria-hidden="true" className={styles.stayDateIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
          strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="16" height="14" rx="2" />
          <path d="M8 4v4m8-4v4M4 11h16" />
        </svg>
        <span className={styles.filterValue}>{value ? formatDate(value.toString()) : 'Stay date'}</span>
      </Button>
      <Popover.Content placement="bottom end">
        <Popover.Dialog aria-label="Stay date" className={styles.calendarPanel}>
          <DateField value={value} onChange={onChange} placeholderValue={defaultDate}>
            <Label>Stay date</Label>
            <DateField.Group fullWidth>
              <DateField.Input>
                {(segment) => <DateField.Segment segment={segment} />}
              </DateField.Input>
            </DateField.Group>
          </DateField>
          <Calendar aria-label="Choose stay date" value={value} defaultFocusedValue={value ?? defaultDate}
            onChange={(date) => { onChange(date); setOpen(false); }}>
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
  );
}

export function ReservationFilters({ propertyDate, filters, onChange, queue = false }: {
  propertyDate: string;
  filters: ReservationFilterValues;
  onChange: (filters: ReservationFilterValues) => void;
  queue?: boolean;
}) {
  const { search, bookingStatus, depositStatus, stayDate } = filters;
  const searchInput = useRef<HTMLInputElement>(null);
  const hasFilters = search !== '' || bookingStatus !== 'all' || depositStatus !== 'all' || stayDate !== null;

  function clearFilters() {
    onChange(emptyFilters);
    searchInput.current?.focus();
  }

  return (
    <div className={styles.toolbar} role="search" aria-label="Search and filters">
      <SearchField fullWidth className={styles.search} value={search} onChange={(value) => onChange({ ...filters, search: value })}>
        <Label className="sr-only">Search reservations</Label>
        <SearchField.Group className={styles.searchControl}>
          <SearchField.SearchIcon />
          <SearchField.Input ref={searchInput} placeholder="Guest name or reference" />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>

      <div className={styles.filters}>
        {!queue ? <><StatusFilter label="Booking status" shortLabel="Booking" options={bookingLabels} value={bookingStatus}
          onChange={(value) => onChange({ ...filters, bookingStatus: value })} />
        <StatusFilter label="Deposit status" shortLabel="Deposit" options={depositLabels} value={depositStatus}
          onChange={(value) => onChange({ ...filters, depositStatus: value })} />
        <StayDateFilter value={stayDate} propertyDate={propertyDate} onChange={(value) => onChange({ ...filters, stayDate: value })} /></> : null}
        {hasFilters ? <Button variant="ghost" className={styles.clearFilters} onPress={clearFilters}>Clear filters</Button> : null}
      </div>
    </div>
  );
}
