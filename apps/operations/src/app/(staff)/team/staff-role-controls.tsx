'use client';

import { LoadErrorState } from '../../../components/load-error-state';
import { Button } from '@heroui/react/button';
import { Checkbox } from '@heroui/react/checkbox';
import { Disclosure } from '@heroui/react/disclosure';
import { FieldError } from '@heroui/react/field-error';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { Select } from '@heroui/react/select';
import { TextField } from '@heroui/react/textfield';
import { useActionState, useState } from 'react';
import { saveTeamRole, updateTeam } from '../../../features/team/team-actions';
import { TeamRoleSelect } from '../../../features/team/team-role-select';
import type { TeamMember } from '../../../features/team/types';
import { isEditableStaffPermission, staffPermissionGroups, type EditableStaffPermission, type StaffRoleDefinition } from '../../../lib/staff-permissions';
import styles from './team-layout.module.css';

function roleDraft(role?: StaffRoleDefinition) {
  const permissions: EditableStaffPermission[] = role?.permissions.filter(isEditableStaffPermission) ?? ['activity.view_own'];
  return {
    targetRole: role?.role ?? null,
    version: role?.version ?? null,
    label: role?.label ?? '',
    permissions,
  };
}

type RoleFeedback = { target: string | null; message: string; error?: boolean } | null;

function Feedback({ message, error }: { message: string; error?: boolean }) {
  return <p role={error ? 'alert' : 'status'} className={error ? 'text-sm text-danger' : styles.inviteFeedback}>{message}</p>;
}

function PermissionCheckbox({ permission, selected, disabled, onChange }: {
  permission: { id: EditableStaffPermission; label: string };
  selected: boolean;
  disabled: boolean;
  onChange(selected: boolean): void;
}) {
  return (
    <Checkbox isSelected={selected} isDisabled={disabled} onChange={onChange}>
      <Checkbox.Content className={styles.permissionCheckbox}>
        <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
        {permission.label}
      </Checkbox.Content>
    </Checkbox>
  );
}

function AssignRoleForm({ roles, members }: { roles: StaffRoleDefinition[]; members: TeamMember[] }) {
  const [memberId, setMemberId] = useState<string | null>(null);
  const [newRole, setNewRole] = useState<string | null>(null);
  const member = members.find(({ id }) => id === memberId);
  const assignedRole = newRole ?? member?.role ?? null;
  const [feedback, assign, isPending] = useActionState(async (_state: RoleFeedback): Promise<RoleFeedback> => {
    if (!member || !assignedRole || assignedRole === member.role) return null;
    const error = await updateTeam({ action: 'change_role', id: member.id, role: assignedRole });
    if (error) return { target: member.id, message: error, error: true };
    setNewRole(null);
    return { target: member.id, message: 'Staff role updated.' };
  }, null);

  return (
    <Form aria-labelledby="assign-role-heading" className={styles.roleForm} action={assign}>
      <h3 id="assign-role-heading">Assign a role</h3>
      <Select value={memberId} onChange={(key) => {
        setMemberId(typeof key === 'string' ? key : null);
        setNewRole(null);
      }} placeholder="Choose a staff member" isDisabled={isPending || !members.length} fullWidth>
        <Label>Staff member</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox items={members}>
            {({ id, name, email, isActive }) => {
              const displayName = name && email ? `${name} · ${email}` : name ?? email ?? 'Staff account';
              const label = isActive ? displayName : `${displayName} (inactive)`;
              return <ListBox.Item id={id} textValue={label}>{label}<ListBox.ItemIndicator /></ListBox.Item>;
            }}
          </ListBox>
        </Select.Popover>
      </Select>
      <TeamRoleSelect label="Role" roles={roles} value={assignedRole} onChange={setNewRole} isDisabled={isPending || !member} />
      <Button type="submit" variant="outline" isPending={isPending} isDisabled={!member || !assignedRole || assignedRole === member.role}>
        Assign role
      </Button>
      {feedback && feedback.target === memberId ? <Feedback {...feedback} /> : null}
    </Form>
  );
}

export function StaffRoleControls({ roles, members, unavailable }: {
  roles: StaffRoleDefinition[];
  members: TeamMember[];
  unavailable: boolean;
}) {
  const [draft, setDraft] = useState(() => roleDraft(roles.find(({ role }) => role === 'reservations_staff')));
  const locked = draft.targetRole === 'resort_admin';
  const [feedback, saveRole, isPending] = useActionState(async (_state: RoleFeedback): Promise<RoleFeedback> => {
    if (locked || unavailable) return null;
    const result = await saveTeamRole(draft);
    if ('error' in result) return { target: draft.targetRole, message: result.error, error: true };
    const { role } = result.data;
    setDraft(roleDraft(role));
    return { target: role.role, message: 'Role saved.' };
  }, null);

  function togglePermission(id: EditableStaffPermission, selected: boolean) {
    const removed = new Set<EditableStaffPermission>([id]);
    for (const group of staffPermissionGroups) {
      if ('requires' in group && group.requires === id) removed.add(group.view.id);
      if (removed.has(group.view.id)) group.actions.forEach(action => removed.add(action.id));
    }
    setDraft((current) => ({
      ...current,
      permissions: selected ? [...current.permissions, id] : current.permissions.filter(permission => !removed.has(permission)),
    }));
  }

  return (
    <Disclosure className={styles.roleDisclosure}>
      <Disclosure.Heading id="staff-roles-heading" level={3}>
        <Disclosure.Trigger className={styles.roleTrigger}>
          Roles &amp; permissions
          <Disclosure.Indicator />
        </Disclosure.Trigger>
      </Disclosure.Heading>
      <Disclosure.Content>
        <Disclosure.Body className={styles.roleBody}>
          {unavailable ? <LoadErrorState title="Couldn’t load role settings" /> : (
            <div className={styles.rolesLayout}>
              <Form aria-labelledby="staff-roles-heading" className={styles.roleForm} action={saveRole}>
                <div className={styles.rolePicker}>
                  <TeamRoleSelect label="Edit role" roles={roles} value={draft.targetRole} isDisabled={isPending}
                    onChange={(role) => setDraft(roleDraft(roles.find((option) => option.role === role)))} />
                  <Button type="button" variant="outline" onPress={() => setDraft(roleDraft())} isDisabled={isPending}>
                    New role
                  </Button>
                </div>
                {locked ? <p className={styles.roleHint}>Resort Admin has full access and can manage roles.</p> : (
                  <>
                    <TextField name="role-label" value={draft.label} onChange={(label) => setDraft((current) => ({ ...current, label }))}
                      maxLength={60} isRequired isDisabled={isPending}>
                      <Label>Role name</Label>
                      <Input />
                      <FieldError />
                    </TextField>
                    <div className={styles.permissionGroups}>
                      {staffPermissionGroups.map(group => {
                        const { label, view, actions } = group;
                        const requiresView = 'requires' in group && !draft.permissions.includes(group.requires);
                        const canView = draft.permissions.includes(view.id);
                        return (
                          <fieldset key={view.id} className={styles.permissionGroup}>
                            <legend>{label}</legend>
                            <PermissionCheckbox permission={view} selected={canView} disabled={isPending || requiresView}
                              onChange={(selected) => togglePermission(view.id, selected)} />
                            {actions.length ? (
                              <div className={styles.permissionActions}>
                                {actions.map((action) => (
                                  <PermissionCheckbox key={action.id} permission={action} selected={draft.permissions.includes(action.id)}
                                    disabled={isPending || !canView} onChange={(selected) => togglePermission(action.id, selected)} />
                                ))}
                              </div>
                            ) : null}
                          </fieldset>
                        );
                      })}
                    </div>
                    <Button type="submit" isPending={isPending}>Save permissions</Button>
                  </>
                )}
                {feedback && feedback.target === draft.targetRole ? <Feedback {...feedback} /> : null}
              </Form>
              <AssignRoleForm roles={roles} members={members} />
            </div>
          )}
        </Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}
