import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { Select } from '@heroui/react/select';
import dialog from '../../../components/dialogs/dialog.module.css';

export function EligibleSpaces({ rooms, selected, change }: {
  rooms: readonly { id: string; name: string }[];
  selected: string[];
  change(ids: string[]): void;
}) {
  return (
    <Select fullWidth selectionMode="multiple" value={selected} onChange={keys => change(keys.map(String))}>
      <Label>Eligible spaces</Label>
      <Select.Trigger>
        <Select.Value>{() => selected.length ? selected.length + ' selected' : 'All spaces'}</Select.Value>
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover className={dialog.choiceMenu}>
        <ListBox>
          {rooms.map(({ id, name }) => (
            <ListBox.Item key={id} id={id} textValue={name}>
              {name}<ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
