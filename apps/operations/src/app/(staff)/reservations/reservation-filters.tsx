'use client';

import { Button } from '@heroui/react/button';
import { Calendar } from '@heroui/react/calendar';
import { DateField } from '@heroui/react/date-field';
import { Label } from '@heroui/react/label';
import { Popover } from '@heroui/react/popover';
import { type CalendarDate, parseDate } from '@internationalized/date';
import { useState } from 'react';
import { bookingLabels, bookingSourceLabels, formatDate } from '../../../features/reservations/preview-data';
import { StaffTableFilters, StaffTableFilterSelect } from '../staff-table-filters';
import filterStyles from '../staff-table-filters.module.css';
import styles from './reservations-layout.module.css';

const depositLabels = { due: 'Due', received: 'Received' };

export type ReservationFilterValues = {
  period?: 'arrival' | 'departure' | 'overdue';
  search: string;
  bookingStatus: string;
  depositStatus: string;
  bookingSource: string;
  stayDate: CalendarDate | null;
};

export const emptyFilters: ReservationFilterValues = {
  search: '', bookingStatus: 'all', depositStatus: 'all', bookingSource: 'all', stayDate: null,
};

export function hasReservationFilters(filters: ReservationFilterValues) {
  return !!filters.period || filters.search !== '' || filters.bookingStatus !== 'all' ||
    filters.depositStatus !== 'all' || filters.bookingSource !== 'all' || filters.stayDate !== null;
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
      <Button variant="outline" className={filterStyles.filterButton} data-filtered={value !== null || undefined}
        aria-label={value ? `Stay date: ${formatDate(value.toString())}` : 'Stay date'}>
        <svg aria-hidden="true" className={filterStyles.filterLabel} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
          strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="16" height="14" rx="2" />
          <path d="M8 4v4m8-4v4M4 11h16" />
        </svg>
        <span className={filterStyles.filterValue}>{value ? formatDate(value.toString()) : 'Stay date'}</span>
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

export function ReservationFilters({ propertyDate, filters, onChange, children, queue = false }: {
  propertyDate: string;
  filters: ReservationFilterValues;
  onChange: (filters: ReservationFilterValues) => void;
  queue?: boolean;
  children?: React.ReactNode;
}) {
  const { search, bookingStatus, depositStatus, bookingSource, stayDate } = filters;
  const hasFilters = hasReservationFilters(filters);

  return (
    <StaffTableFilters searchLabel="Search reservations" placeholder="Guest, room or reference" search={search}
      onSearchChange={(value) => onChange({ ...filters, search: value })}
      onClear={hasFilters ? () => onChange(emptyFilters) : undefined}>
      {!queue ? (
        <>
          <StaffTableFilterSelect label="Booking status" shortLabel="Booking" options={bookingLabels} value={bookingStatus}
            onChange={(value) => onChange({ ...filters, bookingStatus: value })} />
          <StaffTableFilterSelect label="Deposit status" shortLabel="Deposit" options={depositLabels} value={depositStatus}
            onChange={(value) => onChange({ ...filters, depositStatus: value })} />
          <StaffTableFilterSelect label="Booking source" shortLabel="Source" options={bookingSourceLabels} value={bookingSource}
            onChange={(value) => onChange({ ...filters, bookingSource: value })} />
          <StayDateFilter value={stayDate} propertyDate={propertyDate} onChange={(value) => onChange({ ...filters, stayDate: value })} />
        </>
      ) : null}
      {children}
    </StaffTableFilters>
  );
}
