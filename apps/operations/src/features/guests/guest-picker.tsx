'use client';

import { Button } from '@heroui/react/button';
import { ComboBox } from '@heroui/react/combo-box';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { ListBox } from '@heroui/react/list-box';
import { useState } from 'react';
import { matchesGuest, sameContact, type Guest, type GuestProfile } from '../reservations/preview-data';

export function GuestPicker({ profiles, contact, selected, separate, choose, onSeparate }: {
  profiles: GuestProfile[];
  contact: Guest;
  selected?: string;
  separate: boolean;
  choose(profile?: GuestProfile): void;
  onSeparate(): void;
}) {
  const [query, setQuery] = useState('');
  const current = profiles.find(profile => profile.id === selected);
  if (current) return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="min-w-0 wrap-anywhere">Linked to <strong>{current.name}</strong></span>
      <Button size="sm" variant="outline" onPress={() => { setQuery(''); choose(); }}>Clear selection</Button>
    </div>
  );
  const matches = profiles.filter(item => matchesGuest(item, query));
  const duplicates = separate ? [] : profiles.filter(item => sameContact(item, contact));
  const option = (item: GuestProfile) => (
    <div className="grid min-w-0 gap-0.5 text-left wrap-anywhere">
      <span>{item.name}</span>
      <span className="text-xs text-muted">{[item.email, item.phone].filter(Boolean).join(' · ') || 'No contact details'}</span>
    </div>
  );
  return <>
    <ComboBox fullWidth allowsCustomValue inputValue={query} onInputChange={setQuery} items={matches}
      onSelectionChange={id => { const item = profiles.find(p => p.id === id); if (item) choose(item); }}>
      <Label>Search existing guests</Label>
      <ComboBox.InputGroup>
        <Input placeholder="Name, email or contact number" />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox renderEmptyState={() => <p className="p-2 text-sm text-muted">No matching guests</p>}>
          {(item: GuestProfile) => <ListBox.Item id={item.id} textValue={item.name}>{option(item)}</ListBox.Item>}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
    {duplicates.length > 0 && <div className="grid gap-2 text-sm" role="status">
      <p>Contact details match an existing guest. Select a profile or create a separate one.</p>
      {duplicates.map(item => <Button key={item.id} variant="outline" className="h-auto justify-start py-2 whitespace-normal"
        onPress={() => choose(item)}>{option(item)}</Button>)}
      <Button size="sm" variant="outline" onPress={onSeparate}>Create separate profile</Button>
    </div>}
  </>;
}
