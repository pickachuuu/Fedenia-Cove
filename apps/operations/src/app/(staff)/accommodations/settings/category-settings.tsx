import { Button } from '@heroui/react/button';
import { Form } from '@heroui/react/form';
import { Input } from '@heroui/react/input';
import { Label } from '@heroui/react/label';
import { TextField } from '@heroui/react/textfield';
import { useState } from 'react';
import { useStore } from 'zustand';
import { Choice } from '../../../../features/reservations/choice';
import { categoriesFor, categoryId, type Category } from '../../../../features/reservations/preview-data';
import { useReservationPreview } from '../../../../features/reservations/reservation-preview';
import page from '../../staff-page.module.css';
import styles from '../accommodations-layout.module.css';

export function CategorySettings() {
  const { workspace, save, showSaveNotice } = useReservationPreview();
  const { rooms, policy } = useStore(workspace);
  const [editing, setEditing] = useState<Category>();
  const [type, setType] = useState('stay');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  async function update(name: string, item?: Category, archived = false) {
    setBusy(true);
    const error = await save({ kind: 'category', id: item?.id, name,
      facility: item?.facility ?? type === 'facility', archived });
    setBusy(false);
    setProblem(error ?? '');
    if (!error) {
      setEditing(undefined);
      showSaveNotice('Categories updated');
    }
  }

  const categories = categoriesFor(policy);
  return <section className={page.tile + ' ' + styles.policy} id="categories">
    <h2>Space categories</h2>
    <Form key={editing?.id ?? categories.length} className={styles.baseRate} onSubmit={event => {
      event.preventDefault();
      void update(String(new FormData(event.currentTarget).get('category')), editing, editing?.archived);
    }}>
      <div className={styles.pair}>
        <TextField name="category" maxLength={48} defaultValue={editing?.name} isRequired>
          <Label>{editing ? 'Rename category' : 'New category'}</Label><Input placeholder="Garden pavilion" />
        </TextField>
        {!editing && <Choice label="Booking type" options={{ stay: 'Accommodation', facility: 'Facility' }} value={type} set={setType} />}
      </div>
      <div className={styles.line}>
        <Button isDisabled={busy} type="submit">{editing ? 'Save name' : 'Create category'}</Button>
        {editing && <Button type="button" variant="outline" onPress={() => { setEditing(undefined); setProblem(''); }}>Cancel</Button>}
      </div>
    </Form>
    {problem && <p role="alert">{problem}</p>}
    <p className={styles.hint}>Edit each room or facility to reassign it before archiving its category.</p>
    {categories.map(item => {
      const count = rooms.filter(room => categoryId(room) === item.id).length;
      return <div key={item.id} className={styles.line}>
        <div><strong>{item.name}</strong><p className={styles.hint}>{item.facility ? 'Facility' : 'Accommodation'} · {item.archived ? 'Archived' : count + (count === 1 ? ' item' : ' items')}</p></div>
        <div className={styles.line}>
          <Button size="sm" variant="outline" isDisabled={busy} onPress={() => { setEditing(item); setProblem(''); }}>Rename</Button>
          <Button size="sm" variant="outline" isDisabled={busy || !!count}
            onPress={() => update(item.name, item, !item.archived)}>{item.archived ? 'Restore' : 'Archive'}</Button>
        </div>
      </div>;
    })}
  </section>;
}
