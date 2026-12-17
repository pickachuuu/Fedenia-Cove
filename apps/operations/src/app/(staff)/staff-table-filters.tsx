'use client';

import { Drawer } from '@heroui/react/drawer';
import { StaffIcon } from './staff-icon';
import { useMobile } from './use-mobile';
import { Button } from '@heroui/react/button';
import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { SearchField } from '@heroui/react/search-field';
import { Select } from '@heroui/react/select';
import { useRef, useState, type ReactNode } from 'react';
import styles from './staff-table-filters.module.css';

export function StaffTableFilters({ searchLabel, placeholder, search, onSearchChange, onClear, children }: {
  searchLabel: string;
  placeholder: string;
  search: string;
  onSearchChange: (value: string) => void;
  onClear?: () => void;
  children?: ReactNode;
}) {
  const mobile = useMobile();
  const [open, setOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);

  return (
    <div className={styles.toolbar} role="search" aria-label="Search and filters">
      <SearchField fullWidth className={styles.search} value={search} onChange={onSearchChange}>
        <Label className="sr-only">{searchLabel}</Label>
        <SearchField.Group className={styles.searchControl}>
          <SearchField.SearchIcon />
          <SearchField.Input ref={searchInput} placeholder={placeholder} />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>

      {mobile && children ? (
        <Drawer isOpen={open} onOpenChange={setOpen}>
          <Drawer.Trigger className={styles.trigger} data-active={!!onClear || undefined}
            aria-label={onClear ? 'Filters, search or filters applied' : 'Filters'}>
            <StaffIcon name="filters" />
            <span>Filters</span>
          </Drawer.Trigger>
          <Drawer.Backdrop>
            <Drawer.Content placement="bottom">
              <Drawer.Dialog className={styles.sheet}>
                <Drawer.Handle />
                <Drawer.CloseTrigger />
                <Drawer.Header><Drawer.Heading>Filters</Drawer.Heading></Drawer.Header>
                <Drawer.Body className={styles.options}>{children}</Drawer.Body>
                <Drawer.Footer>
                  {onClear && <Button variant="outline" onPress={onClear}>Clear filters</Button>}
                  <Button onPress={() => setOpen(false)}>Done</Button>
                </Drawer.Footer>
              </Drawer.Dialog>
            </Drawer.Content>
          </Drawer.Backdrop>
        </Drawer>
      ) : children || onClear ? (
        <div className={styles.filters}>
          {children}
          {onClear ? (
            <Button variant="outline" className={styles.clearFilters} onPress={() => {
              onClear();
              searchInput.current?.focus();
            }}>
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function StaffTableFilterSelect({ label, shortLabel = label, options, value, onChange }: {
  label: string;
  shortLabel?: string;
  options: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  const mobile = useMobile();
  const isFiltered = value !== 'all';

  return (
    <Select className={styles.filter} value={value} onChange={(key) => onChange(String(key ?? 'all'))}>
      <Label className={mobile ? undefined : 'sr-only'}>{label}</Label>
      <Select.Trigger className={styles.filterButton} data-filtered={isFiltered || undefined}>
        <Select.Value className={styles.filterValue}>
          {({ defaultChildren }) => mobile || isFiltered ? defaultChildren : (
            <>
              <span className={styles.filterLabel}>{label}</span>
              <span className={styles.shortFilterLabel}>{shortLabel}</span>
            </>
          )}
        </Select.Value>
        <Select.Indicator className={styles.filterIndicator} />
      </Select.Trigger>
      <Select.Popover placement="bottom start">
        <ListBox>
          <ListBox.Item id="all" textValue="All">
            All
            <ListBox.ItemIndicator />
          </ListBox.Item>
          {Object.entries(options).map(([id, name]) => (
            <ListBox.Item key={id} id={id} textValue={name}>
              {name}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

type Sort = { column: string | number; direction: 'ascending' | 'descending' };

export function MobileSort({ options, sort, onChange }: {
  options: Record<string, string>;
  sort: Sort;
  onChange(sort: Sort): void;
}) {
  const mobile = useMobile();
  if (!mobile) return null;
  return (
    <>
      <Select value={String(sort.column)} onChange={key => { if (key) onChange({ ...sort, column: key }); }}>
        <Label>Sort by</Label>
        <Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
        <Select.Popover>
          <ListBox>
            {Object.entries(options).map(([key, name]) => (
              <ListBox.Item id={key} key={key} textValue={name}>{name}<ListBox.ItemIndicator /></ListBox.Item>
            ))}
          </ListBox>
        </Select.Popover>
      </Select>
      <Button variant="outline" onPress={() => onChange({ ...sort, direction: sort.direction === 'ascending' ? 'descending' : 'ascending' })}>
        {sort.direction === 'ascending' ? '↑ Ascending' : '↓ Descending'}
      </Button>
    </>
  );
}
