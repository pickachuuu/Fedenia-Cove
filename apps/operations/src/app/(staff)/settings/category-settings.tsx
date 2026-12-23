import { Button } from '@heroui/react/button';
import { Dropdown } from '@heroui/react/dropdown';
import { useState } from 'react';
import { useStore } from 'zustand';
import { Choice } from '../../../features/reservations/choice';
import { bookingTypes, categoriesFor, categoryId, type Category } from '../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import { Field, StaffDialog, useDraft } from '../../../components/dialogs/dialog';
import s from '../../../components/dialogs/dialog.module.css';
import page from '../staff-page.module.css';
import styles from './settings.module.css';

export function CategorySettings() {
  const { workspace, save, showSaveNotice } = useReservationPreview();
  const { rooms, policy } = useStore(workspace);
  const [editor, setEditor] = useState<{ item?: Category }>();
  const editing = editor?.item;
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  async function update(name: string, item?: Category, archived = false, type = 'stay') {
    setBusy(true);
    const error = await save({ kind: 'category', id: item?.id, name,
      bookingType: item?.bookingType ?? (type === 'day' || type === 'facility' ? type : 'stay'),
      facility: item?.facility ?? type === 'facility', archived });
    setBusy(false);
    setProblem(error ?? '');
    if (!error) {
      setEditor(undefined);
      showSaveNotice('Categories updated');
    }
    return error;
  }

  function closeEditor() {
    if (busy) return;
    setEditor(undefined);
    setProblem('');
  }

  function openEditor(item?: Category) {
    setProblem('');
    setEditor({ item });
  }

  const categories = categoriesFor(policy);
  return <section className={page.tile + ' ' + styles.policy} id="categories">
    <header className={styles.categoryHeader}>
      <h2>Space categories</h2>
      <Button size="sm" isDisabled={busy} onPress={() => openEditor()}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M3 3h9l9 9-9 9-9-9Z" /><circle cx="8" cy="8" r="1.25" />
        </svg>
        Add category
      </Button>
    </header>
    {!editor && problem && <p role="alert">{problem}</p>}
    {!categories.length && <p className={styles.hint}>No categories yet.</p>}
    <ul>
      {categories.map(item => {
        const count = rooms.filter(room => categoryId(room) === item.id).length;
        return <li key={item.id} className={styles.row}>
          <div>
            <strong>{item.name}</strong>
            <p className={styles.hint}>{bookingTypes[item.bookingType]}</p>
          </div>
          <span className={styles.hint}>{item.archived ? 'Archived' : count === 1 ? '1 space' : count + ' spaces'}</span>
          <Dropdown>
            <Button isIconOnly size="sm" variant="outline" aria-label={`Actions for ${item.name}`} isDisabled={busy}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
                <circle cx="3" cy="9" r="1.5" /><circle cx="9" cy="9" r="1.5" /><circle cx="15" cy="9" r="1.5" />
              </svg>
            </Button>
            <Dropdown.Popover placement="bottom end">
              <Dropdown.Menu aria-label="Category actions">
                <Dropdown.Item id="rename" onAction={() => openEditor(item)}>Rename</Dropdown.Item>
                <Dropdown.Item id="archive" isDisabled={!!count && !item.archived}
                  onAction={() => update(item.name, item, !item.archived)}>
                  {item.archived ? 'Restore' : count ? 'Reassign spaces to archive' : 'Archive'}
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </li>;
      })}
    </ul>
    {editor && <CategoryDialog editing={editing} categories={categories} onClose={closeEditor}
      onSave={(name, type) => update(name, editing, editing?.archived, type)} />}
  </section>;
}

export function CategoryDialog({ editing: category, categories, onClose, onSave }: {
  editing?: Category; categories: Category[]; onClose(): void; onSave(name: string, type: string): Promise<string | undefined>;
}) {
  const { draft, update, form } = useDraft({ name: category?.name ?? '', type: 'stay' });
  function validate(value: string) {
    const name = value.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!name) return 'Enter a category name.';
    if (categories.some(item => item.id !== category?.id && item.name.toLowerCase() === name)) return 'That category already exists.';
  }
  return <StaffDialog icon={category ? 'edit' : 'settings'} title={category ? 'Rename category' : 'Add category'}
    action={category ? 'Save name' : 'Create category'} form={form} close={onClose} save={() => onSave(draft.name.trim(), draft.type)}>
    <Field label="Category name" value={draft.name} set={name => update({ name })} placeholder="Garden pavilion" maxLength={48} validate={validate} />
    {!category && <Choice label="Booking type" popoverClassName={s.choiceMenu} value={draft.type} set={type => update({ type })}
      options={bookingTypes} />}
  </StaffDialog>;
}
