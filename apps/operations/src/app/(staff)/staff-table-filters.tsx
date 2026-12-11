'use client';

import { Button } from '@heroui/react/button';
import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { SearchField } from '@heroui/react/search-field';
import { Select } from '@heroui/react/select';
import { useRef, type ReactNode } from 'react';
import styles from './staff-table-filters.module.css';

export function StaffTableFilters({ searchLabel, placeholder, search, onSearchChange, onClear, children }: {
  searchLabel: string;
  placeholder: string;
  search: string;
  onSearchChange: (value: string) => void;
  onClear?: () => void;
  children?: ReactNode;
}) {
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

      {children || onClear ? (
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
  const isFiltered = value !== 'all';

  return (
    <Select className={styles.filter} value={value} onChange={(key) => onChange(String(key ?? 'all'))}>
      <Label className="sr-only">{label}</Label>
      <Select.Trigger className={styles.filterButton} data-filtered={isFiltered || undefined}>
        <Select.Value className={styles.filterValue}>
          {({ defaultChildren }) => isFiltered ? defaultChildren : (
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
