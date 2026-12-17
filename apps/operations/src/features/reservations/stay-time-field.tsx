import { Button } from '@heroui/react/button';
import { FieldError } from '@heroui/react/field-error';
import { Label } from '@heroui/react/label';
import { TimeField } from '@heroui/react/time-field';
import { parseTime, type Time } from '@internationalized/date';
import dialog from './reservation-dialog.module.css';

type Props = {
  label: string;
  name?: string;
  initial: string;
  disabled?: boolean;
  onChange?(value: string): void;
};

export function StayTimeField({ label, name, initial, disabled, onChange }: Props) {
  return (
    <TimeField name={name} defaultValue={initial ? parseTime(initial) : null} isDisabled={disabled} isRequired
      hourCycle={12} granularity="minute" fullWidth
      onChange={value => onChange?.(value?.toString() ?? '')}>
      <Label>{label}</Label>
      <TimeField.Group fullWidth>
        <TimeField.Input>
          {segment => <TimeField.Segment segment={segment} />}
        </TimeField.Input>
      </TimeField.Group>
      <FieldError />
    </TimeField>
  );
}

export function ExpectedArrival({ value, onChange }: {
  value: Time | null;
  onChange(value: Time | null): void;
}) {
  return (
    <TimeField value={value} onChange={onChange} hourCycle={12} granularity="minute" fullWidth>
      <Label>Expected arrival <span className={dialog.optional}>(optional)</span></Label>
      <TimeField.Group className={dialog.stayControl} fullWidth>
        <TimeField.Input>
          {(segment) => <TimeField.Segment segment={segment} />}
        </TimeField.Input>
        {value ? (
          <TimeField.Suffix>
            <Button type="button" size="sm" variant="outline" aria-label="Clear expected arrival"
              className={dialog.clearTime} onPress={() => onChange(null)}>
              Clear
            </Button>
          </TimeField.Suffix>
        ) : null}
      </TimeField.Group>
      <FieldError />
    </TimeField>
  );
}
