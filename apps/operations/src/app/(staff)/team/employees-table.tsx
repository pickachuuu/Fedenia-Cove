'use client';

import { LoadErrorState } from '../../../components/load-error-state';
import { useMobile } from '../use-mobile';
import list from '../mobile-records.module.css';
import { EmptyState } from '../../../components/empty-state';
import { Button } from '@heroui/react/button';
import { useStaffPermissions } from '../../../lib/staff-permissions-context';
import { StaffIcon } from '../staff-icon';
import { Card } from '@heroui/react/card';
import { Chip } from '@heroui/react/chip';
import { Table } from '@heroui/react/table';
import { useState } from 'react';
import type { TeamRoleOption } from '../../../features/team/team-role-select';
import type { TeamMember } from '../../../features/team/types';
import page from '../staff-page.module.css';
import { StaffTableFilters, StaffTableFilterSelect } from '../staff-table-filters';
import table from '../staff-table.module.css';
import styles from './team-layout.module.css';

const statusLabels = { active: 'Active', inactive: 'Inactive' };
const emptyFilters = { search: '', role: 'all', status: 'all' };

export function EmployeesTable({ members, roles, error }: {
  members: TeamMember[];
  roles: TeamRoleOption[];
  error?: string;
}) {
  const mobile = useMobile();
  const canInvite = useStaffPermissions().includes('team.create_staff');
  const [filters, setFilters] = useState(emptyFilters);
  const roleLabels = new Map(roles.map(({ role, label }) => [role, label]));
  const query = filters.search.trim().toLocaleLowerCase('en-PH');
  const hasFilters = filters.search !== '' || filters.role !== 'all' || filters.status !== 'all';
  const rows = members.filter(({ name, email, role, isActive }) =>
    (!query || [name, email].some((value) => value?.toLocaleLowerCase('en-PH').includes(query))) &&
    (filters.role === 'all' || role === filters.role) &&
    (filters.status === 'all' || (isActive ? 'active' : 'inactive') === filters.status)
  ).sort((a, b) => (a.name?.trim() || a.email || '').localeCompare(b.name?.trim() || b.email || '', 'en-PH', { sensitivity: 'base' }));

  return (
    <Card className={`${page.tile} ${styles.employees}`}>
      <h2 id="employees-heading">Employees</h2>
      {error ? <LoadErrorState title="Couldn’t load employees" description={error} /> : !members.length ? (
        <EmptyState scene="team" title="No employees yet"
          description="Team members appear here once they accept their invitations.">
          {canInvite && (
            <Button onPress={() => document.getElementById('invite-staff-email')?.focus()}>
              <StaffIcon name="staff" />Invite staff
            </Button>
          )}
        </EmptyState>
      ) : (
        <>
          <StaffTableFilters searchLabel="Search employees" placeholder="Name or email" search={filters.search}
            onSearchChange={(search) => setFilters({ ...filters, search })}
            onClear={hasFilters ? () => setFilters(emptyFilters) : undefined}>
            <StaffTableFilterSelect label="Role" options={Object.fromEntries(roleLabels)} value={filters.role}
              onChange={(role) => setFilters({ ...filters, role })} />
            <StaffTableFilterSelect label="Status" options={statusLabels} value={filters.status}
              onChange={(status) => setFilters({ ...filters, status })} />
          </StaffTableFilters>
          {mobile ? (
            <ul className={list.rows} aria-label="Employees">
              {!rows.length && <li className={table.empty} role="status">No employees match your filters.</li>}
              {rows.map(({ id, name, email, role, isActive }) => (
                <li key={id} className={list.row}>
                  <div className={list.line}>
                    <strong>{name?.trim() || 'Name not set'}</strong>
                    <Chip size="sm" variant="soft" color={isActive ? 'success' : 'default'}>
                      <Chip.Label>{isActive ? statusLabels.active : statusLabels.inactive}</Chip.Label>
                    </Chip>
                  </div>
                  {email && <span>{email}</span>}
                  <span className={list.meta}>{roleLabels.get(role) ?? role}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Table variant="secondary" className={table.table}>
              <Table.ScrollContainer className={table.scroll}>
                <Table.Content aria-labelledby="employees-heading" className={table.content}>
                  <Table.Header>
                    <Table.Column id="employee" isRowHeader className={`${table.column} ${styles.employeeColumn}`}>Employee</Table.Column>
                    <Table.Column id="role" className={table.column}>Role</Table.Column>
                    <Table.Column id="status" className={`${table.column} ${styles.employeeStatusColumn}`}>Status</Table.Column>
                  </Table.Header>
                  <Table.Body renderEmptyState={() => (
                    <p className={table.empty} role="status">No employees match your filters.</p>
                  )}>
                    {rows.map(({ id, name, email, role, isActive }) => (
                      <Table.Row key={id} id={id} className={table.row}>
                        <Table.Cell className={table.cell}>
                          <span className={table.primary}>{name?.trim() || 'Name not set'}</span>
                          {email ? <span className={table.secondary}>{email}</span> : null}
                        </Table.Cell>
                        <Table.Cell className={table.cell}>{roleLabels.get(role) ?? role}</Table.Cell>
                        <Table.Cell className={table.cell}>
                          <Chip size="sm" variant="soft" color={isActive ? 'success' : 'default'}>
                            <Chip.Label>{isActive ? statusLabels.active : statusLabels.inactive}</Chip.Label>
                          </Chip>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table.Content>
              </Table.ScrollContainer>
            </Table>
          )}
        </>
      )}
    </Card>
  );
}
