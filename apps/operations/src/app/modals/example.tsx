'use client';

import { createStore } from 'zustand/vanilla';
import type { DemoSnapshot } from '../../../../../supabase/functions/_shared/demo/commands';
import { categoriesFor, defaultPolicy, sampleReservations } from '../../features/reservations/preview-data';
import { ReservationDialog } from '../../features/reservations/reservation-dialog';
import { PaymentDialog, ReservationExceptionDialog, StayActionDialog } from '../../features/reservations/reservation-operation-dialogs';
import { ReservationPreviewContext } from '../../features/reservations/reservation-preview';
import { sampleRooms } from '../../features/reservations/room-inventory';
import { EditGuest } from '../(staff)/guests/guest-details';
import { RoomDialog, type Editor } from '../(staff)/accommodations/room-dialog';
import { ActivityHistoryDialog } from '../(staff)/reservations/reservation-activity';
import { CategoryDialog } from '../(staff)/settings/category-settings';
import { SignOutDialog } from '../(staff)/staff-header';
import { InvitationDialog } from '../(staff)/team/pending-invitations-tile';
import type { Example } from './catalog';

const startDate = '2027-06-12';
const rooms = sampleRooms(startDate);
const reservations = sampleReservations(startDate);
const [confirmed, pending] = reservations;
const workspace = createStore<DemoSnapshot>(() => ({ rooms, reservations, startDate, version: 1, notifications: [], guests: [], notes: [], communications: [] }));

function releaseEditor(future: boolean): Extract<Editor, { kind: 'release' }> {
  const room = rooms.find(item => item.blocks?.some(block => (block.arrival > startDate) === future))!;
  const block = room.blocks!.find(item => (item.arrival > startDate) === future)!;
  return { kind: 'release', room, block };
}

const editors = {
  'add-space': { kind: 'room' },
  'edit-space': { kind: 'room', room: rooms[0] },
  block: { kind: 'block' },
  reopen: releaseEditor(false),
  'cancel-block': releaseEditor(true),
} satisfies Record<string, Editor>;

export function DialogExample({ id, close }: { id: Example[0]; close(): void }) {

  async function finish() {
    await new Promise(resolve => setTimeout(resolve, 550));
    close();
    return undefined;
  }

  switch (id) {
    case 'new':
    case 'edit':
      return <ReservationDialog temporary rooms={rooms} reservations={reservations} propertyDate={startDate}
        reservation={id === 'edit' ? confirmed : undefined} onCancel={close} onSave={finish} />;
    case 'history':
      return <ActivityHistoryDialog reservation={confirmed} onClose={close} />;
    case 'deposit':
    case 'payment':
      return <PaymentDialog reservation={id === 'deposit' ? pending : confirmed} onClose={close} onSave={finish} />;
    case 'check-in':
    case 'check-out':
    case 'unsettled':
    case 'paid':
      return <StayActionDialog action={id === 'check-in' ? 'check-in' : 'check-out'}
        reservation={id === 'paid' ? { ...confirmed, total: confirmed.deposit } : confirmed}
        canRecordPayment={id !== 'unsettled'} onConfirm={finish} onClose={close} />;
    case 'cancel':
    case 'no-show':
    case 'undo-check-in':
      return <ReservationExceptionDialog action={id} reservation={confirmed} onConfirm={finish} onClose={close} />;
    case 'add-category':
    case 'rename-category':
      return <CategoryDialog editing={id === 'rename-category' ? categoriesFor(defaultPolicy)[0] : undefined}
        categories={categoriesFor(defaultPolicy)} onClose={close} onSave={finish} />;
    case 'send':
    case 'resend':
    case 'revoke':
      return <InvitationDialog email="sam@example.com" roleLabel="Reservations Staff" revoking={id === 'revoke'}
        unsent={id === 'send'} busy={false} onClose={close} confirm={close} />;
    case 'sign-out':
      return <SignOutDialog action={close} onClose={close} />;
    default:
      return (
        <ReservationPreviewContext.Provider value={{
          workspace, enabled: true, pending: false, previewId: null, canCreate: false,
          save: finish, refreshBookings: async () => true,
          openCreation() {}, dismissSaveNotice() {}, showSaveNotice() {},
        }}>
          {id === 'edit-guest' ? <EditGuest guest={{ ...confirmed.guest, id: 'sample' }} close={close} />
            : <RoomDialog editor={editors[id]} close={close} onAdded={close} />}
        </ReservationPreviewContext.Provider>
      );
  }
}
