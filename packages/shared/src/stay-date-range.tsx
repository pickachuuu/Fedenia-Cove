import { DateField } from '@heroui/react/date-field';
import { DateRangePicker } from '@heroui/react/date-range-picker';
import { FieldError } from '@heroui/react/field-error';
import { Label } from '@heroui/react/label';
import { RangeCalendar } from '@heroui/react/range-calendar';
import type { ReactNode } from 'react';
import type { CalendarDate } from '@internationalized/date';

export type DateRange = { start: CalendarDate; end: CalendarDate };

export function StayDateRange({ block = false, trigger, calendar, minimumDate, isDisabled, value, onChange }: {
  block?: boolean;
  trigger?: { content: ReactNode; label: string };
  calendar?: {
    onOpenChange(open: boolean): void;
    onFocusChange(date: CalendarDate): void;
    renderDay(date: CalendarDate, label: string): ReactNode;
    header?: ReactNode;
    footer: ReactNode;
  };
  minimumDate?: CalendarDate;
  isDisabled: boolean;
  value: DateRange | null;
  onChange(value: DateRange | null): void;
}) {
  return (
    <DateRangePicker onOpenChange={calendar?.onOpenChange} aria-label={trigger?.label} value={value} onChange={onChange} minValue={minimumDate} isRequired isDisabled={isDisabled}
      validate={(range) => range && range.start.compare(range.end) >= 0 ? 'Choose an end date after the start date.' : null}>
      {!trigger && <Label>{block ? 'Block start and reopening date' : 'Check-in and check-out'}</Label>}
      <DateField.Group fullWidth>
        {trigger ? (
          <DateRangePicker.Trigger aria-label={trigger.label}>
            {trigger.content}
          </DateRangePicker.Trigger>
        ) : (
          <>
            <DateField.InputContainer>
              <DateField.Input slot="start">
                {(segment) => <DateField.Segment segment={segment} />}
              </DateField.Input>
              <DateRangePicker.RangeSeparator />
              <DateField.Input slot="end">
                {(segment) => <DateField.Segment segment={segment} />}
              </DateField.Input>
            </DateField.InputContainer>
            <DateField.Suffix>
              <DateRangePicker.Trigger aria-label={block ? 'Choose block dates' : 'Choose stay dates'}>
                <DateRangePicker.TriggerIndicator />
              </DateRangePicker.Trigger>
            </DateField.Suffix>
          </>
        )}
      </DateField.Group>
      <FieldError />
      <DateRangePicker.Popover placement="bottom start">
        {calendar?.header}
        <RangeCalendar onFocusChange={calendar?.onFocusChange} minValue={minimumDate} aria-label={block ? 'Block dates' : 'Stay dates'}>
          <RangeCalendar.Header>
            <RangeCalendar.YearPickerTrigger>
              <RangeCalendar.YearPickerTriggerHeading />
              <RangeCalendar.YearPickerTriggerIndicator />
            </RangeCalendar.YearPickerTrigger>
            <RangeCalendar.NavButton slot="previous" />
            <RangeCalendar.NavButton slot="next" />
          </RangeCalendar.Header>
          <RangeCalendar.Grid>
            <RangeCalendar.GridHeader>
              {(day) => <RangeCalendar.HeaderCell>{day}</RangeCalendar.HeaderCell>}
            </RangeCalendar.GridHeader>
            <RangeCalendar.GridBody>
              {(date) => <RangeCalendar.Cell date={date}>
                {calendar ? ({ formattedDate }) => calendar.renderDay(date, formattedDate) : undefined}
              </RangeCalendar.Cell>}
            </RangeCalendar.GridBody>
          </RangeCalendar.Grid>
          <RangeCalendar.YearPickerGrid>
            <RangeCalendar.YearPickerGridBody>
              {({ year }) => <RangeCalendar.YearPickerCell year={year} />}
            </RangeCalendar.YearPickerGridBody>
          </RangeCalendar.YearPickerGrid>
        </RangeCalendar>
        {calendar?.footer}
      </DateRangePicker.Popover>
    </DateRangePicker>
  );
}
