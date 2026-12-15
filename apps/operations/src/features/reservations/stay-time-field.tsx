import { FieldError } from '@heroui/react/field-error';
import { Label } from '@heroui/react/label';
import { TimeField } from '@heroui/react/time-field';
import { parseTime } from '@internationalized/date';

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
