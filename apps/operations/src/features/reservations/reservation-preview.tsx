'use client';

import { Button } from '@heroui/react/button';
import { toast } from '@heroui/react/toast';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { DemoChange, DemoSnapshot } from '../../../../../supabase/functions/_shared/demo/commands';
import { control } from '../../app/continuity/action';
import { requestDemo } from './demo-api';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { ReservationDialog } from './reservation-dialog';
import type { ReservationDraft } from './workspace';

const bookingQuery = { queryKey: ['operations-demo'] } as const;
const receiptKey = 'cove:pending-operation';
const refreshInterval = 60_000;

function createDemoStore(startDate: string) {
  return createStore<DemoSnapshot>(() => ({ startDate, version: 0, guests: [], notes: [], communications: [], rooms: [], reservations: [], notifications: [] }));
}

type ReservationPreviewValue = {
  save(change: DemoChange): Promise<string | undefined>;
  syncStatus?: string;
  enabled: boolean;
  previewId: string | null;
  pending: boolean;
  retryLoad?: () => void;
  refreshBookings(): Promise<boolean>;
  canCreate: boolean;
  openCreation(guestId?: string): void;
  dismissSaveNotice(): void;
  showSaveNotice(message: string): void;
  workspace: ReturnType<typeof createDemoStore>;
};

export const ReservationPreviewContext = createContext<ReservationPreviewValue | null>(null);

export function ReservationPreview({ children, enabled, previewId, propertyDate }: {
  children: ReactNode;
  enabled: boolean;
  propertyDate: string;
  previewId: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const permissions = useStaffPermissions();
  const canCreate = permissions.includes('reservations.view') && permissions.includes('reservations.create');
  const [guestId, setGuestId] = useState<string>();
  const [isOpen, setOpen] = useState(false);
  const saveNotice = useRef<string>(undefined);
  const [workspace] = useState(() => createDemoStore(propertyDate));
  const [client] = useState(() => new QueryClient());
  const saving = useRef(false);
  const version = useStore(workspace, (state) => state.version);
  const reservations = useStore(workspace, (state) => state.reservations);
  const shared = enabled && (permissions.includes('guests.view') || permissions.includes('reservations.view') ||
    permissions.includes('calendar.view') || permissions.includes('accommodations.view'));

  const locked=useRef(true);
  const generation=useRef(0);
  const [connection,setConnection]=useState('Synchronizing');
  const [expires,setExpires]=useState<number>();
  const [notice,setNotice]=useState<string>();
  const [outcome,setOutcome]=useState<string>();
  const pendingId=useRef<string | null>(null);
  const ready = shared && version > 0;
  const load = useQuery({
    ...bookingQuery,
    enabled: shared,
    retry: 1,
    staleTime: refreshInterval,
    refetchInterval: refreshInterval,
    queryFn: async () => {
      const token=generation.current;
      const result = await requestDemo({ kind: 'load' }, previewId);
      if (result.denied) {
        locked.current=true;
        workspace.setState(createDemoStore(propertyDate).getState(),true);
        client.clear();
        window.location.replace('/login');
      }
      if ('error' in result) throw new Error(result.error);
      if (token!==generation.current || !navigator.onLine) throw new Error('Reconnecting');
      locked.current=!!result.service?.paused;
      setExpires(result.expires);
      setNotice(result.service?.notice);
      setConnection(old=>old==='Offline'||old==='Reconnecting'?'Restored':'Connected');
      const current = workspace.getState();
      return result.snapshot.version < current.version ? current : result.snapshot;
    },
  }, client);

  useEffect(()=>{
    if (!shared) return;
    try { pendingId.current=sessionStorage.getItem(receiptKey); } catch { /* Memory only */ }
    if (pendingId.current) setOutcome('Check the last save before continuing.');
    function offline(){
      generation.current++;
      locked.current=true;
      setConnection('Offline');
    }
    function online(){
      locked.current=true;
      setConnection('Reconnecting');
      void client.invalidateQueries(bookingQuery);
    }
    if (!navigator.onLine) offline();
    window.addEventListener('offline',offline);
    window.addEventListener('online',online);
    return ()=>{
      window.removeEventListener('offline',offline);
      window.removeEventListener('online',online);
    };
  },[client,shared]);
  useEffect(()=>{
    if (!load.isError) return;
    locked.current=true;
    if (navigator.onLine) setConnection('Reconnecting');
    const timer=setTimeout(()=>void client.invalidateQueries(bookingQuery),15000);
    return ()=>clearTimeout(timer);
  },[load.isError,load.errorUpdatedAt,client]);

  useEffect(()=>{
    if (!expires || !shared) return;
    const timer=setTimeout(()=>{
      locked.current=true;
      generation.current++;
      setOpen(false);
      workspace.setState(createDemoStore(propertyDate).getState(),true);
      client.clear();
      window.location.replace('/login');
    },Math.max(0,Math.min(2147483647,expires*1000-Date.now())));
    return ()=>clearTimeout(timer);
  },[client,expires,propertyDate,shared,workspace]);

  function remember(id:string|null) {
    pendingId.current=id;
    try {
      if (id) sessionStorage.setItem(receiptKey,id);
      else sessionStorage.removeItem(receiptKey);
    } catch { /* Never cache guest details */ }
  }
  async function checkSave(){
    const id=pendingId.current;
    if (!id) return;
    try {
      const prior=await control({action:'reconcile',id});
      if (!prior.result || prior.result==='pending') return setOutcome('Awaiting verification. Ask an admin to check Needs review.');
      if (!(await load.refetch()).isSuccess) throw Error();
      if (prior.result!=='absent') await control({action:'ack',id});
      remember(null);
      if (prior.result==='saved') setOpen(false);
      setOutcome(prior.result==='saved' ? 'Saved • '+(prior.reference || prior.kind)+'. Do not submit it again.' :
        'No confirmed save. Check the refreshed register before trying again.');
    } catch { setOutcome('Verification unavailable. Check again before retrying.'); }
  }

  // Query owns the snapshot. Zustand selectors subscribe to its structurally shared slices.
  useEffect(() => {
    if (load.data && load.data.version >= workspace.getState().version) {
      workspace.setState(load.data, true);
    }
  }, [load.data, workspace]);

  useEffect(() => {
    const expiries = reservations.flatMap((item) =>
      item.status === 'pending' && item.holdUntil ? [Date.parse(item.holdUntil)] :
        item.inventoryHold ? [Date.parse(item.inventoryHold.until)] : item.requests?.flatMap(q => q.status === 'paying' && q.payment && Date.parse(q.payment.until) > Date.now()
          ? [Date.parse(q.payment.until)] : []) ?? []);
    if (!expiries.length) return;
    const delay = Math.min(2_147_483_647, Math.max(1000, Math.min(...expiries) - Date.now()));
    const timer = setTimeout(() => void client.invalidateQueries(bookingQuery), delay);
    return () => clearTimeout(timer);
  }, [client, reservations]);

  const save = useCallback(async (change: DemoChange) => {
    if (locked.current || !navigator.onLine) return 'Read-only until synchronization completes.';
    if (pendingId.current) return 'Check the previous save before continuing.';
    if (saving.current) return 'A change is already being saved.';
    if (!shared || !version) return 'Booking data is unavailable.';
    saving.current = true;
    try {
      await client.cancelQueries(bookingQuery);
      if (locked.current || !navigator.onLine) return 'Read-only until synchronization completes.';
      const id=previewId ? undefined : crypto.randomUUID();
      if (id) remember(id);
      const result = await requestDemo({ version, change }, previewId,id);
      if (result.denied) window.location.replace('/login');
      remember(null);
      if (id && !('error' in result)) void control({action:'ack',id}).catch(()=>{});
      if ('error' in result && /permission|permitted/i.test(result.error)) void client.invalidateQueries(bookingQuery);
      if ('error' in result) {
        if (result.stale) void client.invalidateQueries(bookingQuery);
        return result.error;
      }
      if (result.snapshot.version >= workspace.getState().version) {
        const snapshot = client.setQueryData<DemoSnapshot>(bookingQuery.queryKey, result.snapshot);
        if (snapshot) workspace.setState(snapshot, true);
        void client.invalidateQueries({ queryKey: ['activity'] });
      }
    } catch {
      locked.current=true;
      if (pendingId.current) setOutcome('Save outcome unknown. Check before resubmitting.');
      setConnection(navigator.onLine?'Reconnecting':'Offline');
      void client.invalidateQueries(bookingQuery);
      return 'Could not confirm the save. Reload and check the record before retrying.';
    } finally {
      saving.current = false;
    }
  }, [client, previewId, shared, version, workspace]);

  const dismissSaveNotice = useCallback(() => {
    if (saveNotice.current) toast.close(saveNotice.current);
    saveNotice.current = undefined;
  }, []);

  const showSaveNotice = useCallback((message: string) => {
    dismissSaveNotice();
    saveNotice.current = toast.success(message);
  }, [dismissSaveNotice]);

  const { isError, refetch } = load;
  const syncStatus = shared && !previewId ? connection + (load.dataUpdatedAt
    ? ' · ' + new Date(load.dataUpdatedAt).toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }) + ' PHT'
    : '') : undefined;
  const preview = useMemo(() => ({
    enabled: ready,
    syncStatus,
    previewId,
    pending: shared && !ready,
    refreshBookings: async () => (await refetch()).isSuccess,
    retryLoad: isError ? () => void refetch() : undefined,
    save,
    canCreate,
    workspace,
    dismissSaveNotice,
    showSaveNotice,
    openCreation(id?: string) {
      if (!ready || !canCreate) return;
      dismissSaveNotice();
      setGuestId(id);
      setOpen(true);
    },
  }), [syncStatus, shared, ready, previewId, isError, refetch, save, canCreate, workspace, dismissSaveNotice, showSaveNotice]);

  async function saveNewReservation(draft: ReservationDraft) {
    if (!enabled || !canCreate) return 'You don’t have permission to create reservations.';
    const error = await save({ kind: 'create', draft });
    if (error) return error;

    setOpen(false);
    if (pathname !== '/reservations') router.push('/reservations');
    showSaveNotice('Preview reservation created');
  }

  return (
    <QueryClientProvider client={client}>
      <ReservationPreviewContext.Provider value={preview}>
        {shared && (notice || outcome || connection === 'Offline' || connection === 'Reconnecting') && (
          <div role="status" className="fixed bottom-5 left-1/2 z-40 flex w-max max-w-[90vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border bg-surface px-4 py-3 text-sm shadow-lg">
            {(connection === 'Offline' || connection === 'Reconnecting') && <strong>{connection}</strong>}
            {notice && <strong>{notice}</strong>}
            {locked.current && <span>Read-only</span>}
            {outcome && <strong>{outcome}</strong>}
            {outcome && <Button size="sm" variant="outline" onPress={() => pendingId.current ? void checkSave() : setOutcome(undefined)}>
              {pendingId.current ? 'Check save' : 'Dismiss'}
            </Button>}
          </div>
        )}
        {children}
        {ready && canCreate && isOpen ? (
          <NewReservationDialog
            initialGuestId={guestId}
            temporary={!!previewId}
            propertyDate={propertyDate}
            workspace={workspace}
            onCancel={() => setOpen(false)}
            onSave={saveNewReservation}
          />
        ) : null}
      </ReservationPreviewContext.Provider>
    </QueryClientProvider>
  );
}

function NewReservationDialog({ workspace, ...props }: {
  workspace: ReturnType<typeof createDemoStore>;
} & Omit<React.ComponentProps<typeof ReservationDialog>, 'rooms' | 'reservations' | 'reservation'>) {
  const reservations = useStore(workspace, (state) => state.reservations);
  const profiles = useStore(workspace, state => state.guests);
  const policy = useStore(workspace, state => state.policy);
  const rooms = useStore(workspace, (state) => state.rooms);
  const guest = useStore(workspace, state => state.guests?.find(item => item.id === props.initialGuestId));
  // Keep the revision that supplied the displayed quote until the dialog closes.
  const [onSave] = useState(() => props.onSave);
  return <ReservationDialog {...props} profiles={profiles} initialGuest={guest} onSave={onSave} policy={policy} rooms={rooms} reservations={reservations} />;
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
      <Button variant="primary" isDisabled={!enabled} onPress={() => openCreation()} aria-haspopup="dialog"
        aria-describedby={enabled ? undefined : 'reservation-preview-only'}>
        <NewReservationIcon />
        New reservation
      </Button>
      {!enabled ? <p id="reservation-preview-only" className="mt-1 text-xs text-muted">Available in preview mode</p> : null}
    </div>
  );
}
