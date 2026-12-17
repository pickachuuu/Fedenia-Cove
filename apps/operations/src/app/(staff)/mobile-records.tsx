'use client';

import { Modal } from '@heroui/react/modal';
import type { ReactNode } from 'react';
import { useStaffRoute } from './staff-route';
import { useMobile } from './use-mobile';
import styles from './mobile-records.module.css';

export function useRecordNavigation(key: 'guest' | 'reference') {
  const { params, update, changing } = useStaffRoute();
  function openRecord(value: string) {
    const next = new URLSearchParams(params);
    next.set(key, value);
    update(next, 'push', { staffRecord: key });
  }

  function closeRecord() {
    if (!changing && history.state?.staffRecord === key) {
      history.back();
      return;
    }
    const next = new URLSearchParams(params);
    next.delete(key);
    update(next, 'replace');
  }
  return { openRecord, closeRecord };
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
