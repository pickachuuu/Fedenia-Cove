'use client';

import { Button } from '@heroui/react/button';
import { Popover } from '@heroui/react/popover';
import { Switch } from '@heroui/react/switch';
import { useTransition } from 'react';
import { setEmptyPreview } from '../../lib/empty-preview';
import styles from './staff-layout.module.css';

export function DevTools({ empty }: { empty: boolean }) {
  const [pending, startTransition] = useTransition();

  return (
    <Popover key={String(empty)}>
      <Button className={`${styles.link} ${styles.devTools}`} data-empty={empty || undefined}
        aria-label={empty ? 'Dev tools · Temporary workspace on' : 'Dev tools'}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
          strokeLinecap="round" strokeLinejoin="round">
          <path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" />
        </svg>
        <span>{empty ? 'Temporary' : 'Dev tools'}</span>
      </Button>
      <Popover.Content placement="right bottom">
        <Popover.Dialog aria-label="Dev tools" className={styles.devPanel}>
          <strong>Dev tools</strong>
          <Switch className={styles.devSwitch} isSelected={empty} isDisabled={pending} aria-label="Hide all entries"
            onChange={(next) => startTransition(() => setEmptyPreview(next))}>
            <Switch.Control><Switch.Thumb /></Switch.Control>
            <Switch.Content>Hide all entries</Switch.Content>
          </Switch>
          <p>Use sample details only. Switching back discards temporary records. Invitations won’t send email.</p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
