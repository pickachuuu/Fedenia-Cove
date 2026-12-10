'use client';

import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { Select } from '@heroui/react/select';
import type { StaffRoleDefinition } from '../../lib/staff-permissions';

export type TeamRoleOption = Pick<StaffRoleDefinition, 'role' | 'label'>;

export function TeamRoleSelect({ roles, label, value, onChange, isDisabled }: {
  roles: TeamRoleOption[];
  label: string;
  value: string | null;
  onChange(role: string): void;
  isDisabled?: boolean;
}) {
  return (
    <Select value={value} onChange={(key) => { if (typeof key === 'string') onChange(key); }}
      placeholder="Choose a role" isDisabled={isDisabled} fullWidth>
      <Label>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox items={roles}>
          {({ role, label: name }) => (
            <ListBox.Item id={role} textValue={name}>
              {name}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          )}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
