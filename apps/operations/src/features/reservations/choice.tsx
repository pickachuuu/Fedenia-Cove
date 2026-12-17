import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { Select } from '@heroui/react/select';

export function Choice({ label, options, value, set, popoverClassName }: {
  label: string; options: Record<string, string>; value: string; set(value: string): void;
  popoverClassName?: string;
}) {
  return <Select fullWidth value={value} onChange={(key) => key && set(String(key))}>
    <Label>{label}</Label>
    <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
    <Select.Popover className={popoverClassName}><ListBox>{Object.entries(options).map(([id, name]) =>
      <ListBox.Item key={id} id={id} textValue={name}>{name}<ListBox.ItemIndicator /></ListBox.Item>)}</ListBox></Select.Popover>
  </Select>;
}
