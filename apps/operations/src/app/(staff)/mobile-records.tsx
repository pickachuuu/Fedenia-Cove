'use client';

import { Modal } from '@heroui/react/modal';
import type { ReactNode } from 'react';
import { useMobile } from './use-mobile';
import styles from './mobile-records.module.css';

// Native history keeps the filtered list mounted while Next updates useSearchParams.
export function openRecord(key: 'guest' | 'reference', value: string) {
  const url = new URL(location.href);
  url.searchParams.set(key, value);
  history.pushState({ staffRecord: key }, '', url);
}

export function closeRecord(key: 'guest' | 'reference') {
  if (history.state?.staffRecord === key) {
    history.back();
    return;
  }
  // A direct link may have no preceding directory entry.
  const url = new URL(location.href);
  url.searchParams.delete(key);
  history.replaceState(null, '', url);
}

export function RecordView({ label, close, children }: { label: string; close(): void; children: ReactNode }) {
  const mobile = useMobile();
  if (!mobile) return children;
  return (
    <Modal.Backdrop isOpen onOpenChange={open => { if (!open) close(); }}>
      <Modal.Container size="full" scroll="inside" className={styles.container}>
        <Modal.Dialog aria-label={label} className={styles.detail}>
          <Modal.Body className={styles.body}>{children}</Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
