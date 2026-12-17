'use client';

import { Button, buttonVariants } from '@heroui/react/button';
import { Popover } from '@heroui/react/popover';
import { Switch } from '@heroui/react/switch';
import { useTransition } from 'react';
import { setEmptyPreview } from '../../lib/empty-preview';
import styles from './staff-layout.module.css';

export function DevTools({ empty }: { empty: boolean }) {
  return (
    <Popover key={String(empty)}>
      <Button isIconOnly className={styles.devTools} data-empty={empty || undefined}
        aria-label={empty ? 'Dev tools · Temporary workspace on' : 'Dev tools'}>
        <svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
          strokeLinecap="round" strokeLinejoin="round">
          <path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" />
        </svg>
      </Button>
      <Popover.Content placement="top end">
        <Popover.Dialog aria-label="Dev tools" className={styles.devPanel}>
          <DevSettings empty={empty} />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

export function DevSettings({ empty }: { empty: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className={styles.devPanel}>
      <strong>Dev tools</strong>
      <Switch isSelected={empty} isDisabled={pending} aria-label="Hide all entries"
        onChange={(next) => startTransition(() => setEmptyPreview(next))}>
        <Switch.Content className="min-h-10 w-full">
          <Switch.Control><Switch.Thumb /></Switch.Control>
          Hide all entries
        </Switch.Content>
      </Switch>
      <p>Use sample details only. Switching back discards temporary records. Invitations won’t send email.</p>
      <a className={buttonVariants({ variant: 'outline', size: 'sm' })} href="/modals" target="_blank" rel="noopener">
        Open modal gallery
      </a>
    </div>
  );
}
