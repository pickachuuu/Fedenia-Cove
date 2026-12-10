'use client';

import { Button } from '@heroui/react/button';
import { Toast, toast } from '@heroui/react/toast';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { ReservationDialog } from './reservation-dialog';
import { createWorkspace, type ReservationDraft } from './workspace';

type ReservationPreviewValue = {
  enabled: boolean;
  canCreate: boolean;
  openCreation(): void;
  dismissSaveNotice(): void;
  showSaveNotice(message: string): void;
  workspace: ReturnType<typeof createWorkspace>;
};

const ReservationPreviewContext = createContext<ReservationPreviewValue | null>(null);

export function ReservationPreview({ children, enabled, propertyDate, actor }: {
  children: ReactNode;
  enabled: boolean;
  propertyDate: string;
  actor: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const permissions = useStaffPermissions();
  const canCreate = permissions.includes('reservations.view') && permissions.includes('reservations.create');
  const [isOpen, setOpen] = useState(false);
  const saveNotice = useRef<string>(undefined);
  const [workspace] = useState(() => {
    const store = createWorkspace(propertyDate, actor);
    if (enabled) store.getState().loadExamples();
    return store;
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    function scheduleExpiry() {
      clearTimeout(timer);
      let next = Infinity;
      for (const { status, holdUntil } of workspace.getState().reservations) {
        if (status === 'pending' && holdUntil) next = Math.min(next, Date.parse(holdUntil));
      }
      if (Number.isFinite(next)) {
        timer = setTimeout(() => {
          workspace.getState().expireHolds();
          scheduleExpiry();
        }, Math.max(0, Math.min(2_147_483_647, next - Date.now())));
      }
    }

    const unsubscribe = workspace.subscribe(scheduleExpiry);
    scheduleExpiry();
    return () => { unsubscribe(); clearTimeout(timer); };
  }, [workspace]);
  const dismissSaveNotice = useCallback(() => {
    if (saveNotice.current) toast.close(saveNotice.current);
    saveNotice.current = undefined;
  }, []);

  const showSaveNotice = useCallback((message: string) => {
    dismissSaveNotice();
    saveNotice.current = toast.success(message);
  }, [dismissSaveNotice]);

  const preview = useMemo(() => ({
    enabled,
    canCreate,
    workspace,
    dismissSaveNotice,
    showSaveNotice,
    openCreation() {
      if (!enabled || !canCreate) return;
      dismissSaveNotice();
      setOpen(true);
    },
  }), [enabled, canCreate, workspace, dismissSaveNotice, showSaveNotice]);

  function saveNewReservation(draft: ReservationDraft) {
    if (!enabled || !canCreate) return 'You don’t have permission to create reservations.';
    const result = workspace.getState().createReservation(draft);
    if ('error' in result) return result.error;

    setOpen(false);
    if (pathname !== '/reservations') router.push('/reservations');
    showSaveNotice('Preview reservation created');
  }

  return (
    <ReservationPreviewContext.Provider value={preview}>
      {children}
      {enabled ? <Toast.Provider /> : null}
      {enabled && canCreate && isOpen ? (
        <NewReservationDialog
          propertyDate={propertyDate}
          workspace={workspace}
          onCancel={() => setOpen(false)}
          onSave={saveNewReservation}
        />
      ) : null}
    </ReservationPreviewContext.Provider>
  );
}

function NewReservationDialog({ workspace, ...props }: {
  workspace: ReturnType<typeof createWorkspace>;
} & Omit<React.ComponentProps<typeof ReservationDialog>, 'reservations' | 'reservation'>) {
  const reservations = useStore(workspace, (state) => state.reservations);
  return <ReservationDialog {...props} reservations={reservations} />;
}

export function useReservationPreview() {
  const preview = useContext(ReservationPreviewContext);
  if (!preview) throw new Error('Reservation controls require the staff layout.');
  return preview;
}

export function NewReservationIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM4 9h16M8 2v4m8-4v4m-7 8 2 2 4-4" />
    </svg>
  );
}

export function NewReservationButton({ className }: { className?: string }) {
  const { enabled, canCreate, openCreation } = useReservationPreview();
  if (!canCreate) return null;

  return (
    <div className={className}>
      <Button variant="primary" isDisabled={!enabled} onPress={openCreation} aria-haspopup="dialog"
        aria-describedby={enabled ? undefined : 'reservation-preview-only'}>
        <NewReservationIcon />
        New reservation
      </Button>
      {!enabled ? <p id="reservation-preview-only" className="mt-1 text-xs text-muted">Available in preview mode</p> : null}
    </div>
  );
}
