import { Button } from '@heroui/react/button';
import { Calendar } from '@heroui/react/calendar';
import { DateField } from '@heroui/react/date-field';
import { DatePicker } from '@heroui/react/date-picker';
import { FieldError } from '@heroui/react/field-error';
import { Label } from '@heroui/react/label';
import { parseDate, parseDateTime } from '@internationalized/date';

type Props = {
  label: string;
  value: string;
  minimum?: string;
  disabled?: boolean;
  includeTime?: boolean;
  onChange(value: string): void;
};

export function BookingDatePicker({ label, value, minimum, disabled, includeTime, onChange }: Props) {
  const date = !value ? null : includeTime ? parseDateTime(value) : parseDate(value);
  const picker = (
    <DatePicker value={date} minValue={minimum ? parseDate(minimum) : undefined} isDisabled={disabled}
      granularity={includeTime ? 'minute' : 'day'} hourCycle={12}
      onChange={next => onChange(next?.toString().slice(0, includeTime ? 16 : 10) ?? '')}>
      <Label>{label}</Label>
      <DateField.Group fullWidth>
        <DateField.Input>{segment => <DateField.Segment segment={segment} />}</DateField.Input>
        <DateField.Suffix>
          <DatePicker.Trigger aria-label="Choose date"><DatePicker.TriggerIndicator /></DatePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <FieldError />
      <DatePicker.Popover placement="bottom start">
        <Calendar aria-label={label}>
          <Calendar.Header>
            <Calendar.YearPickerTrigger>
              <Calendar.YearPickerTriggerHeading />
              <Calendar.YearPickerTriggerIndicator />
            </Calendar.YearPickerTrigger>
            <Calendar.NavButton slot="previous" />
            <Calendar.NavButton slot="next" />
          </Calendar.Header>
          <Calendar.Grid>
            <Calendar.GridHeader>{day => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
            <Calendar.GridBody>{day => <Calendar.Cell date={day} />}</Calendar.GridBody>
          </Calendar.Grid>
          <Calendar.YearPickerGrid>
            <Calendar.YearPickerGridBody>{({ year }) => <Calendar.YearPickerCell year={year} />}</Calendar.YearPickerGridBody>
          </Calendar.YearPickerGrid>
        </Calendar>
      </DatePicker.Popover>
    </DatePicker>
  );
  if (!includeTime) return picker;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {picker}
      {value && <Button type="button" className="self-start" size="sm" variant="outline"
        onPress={() => onChange('')}>Clear expiry</Button>}
    </div>
  );
}
