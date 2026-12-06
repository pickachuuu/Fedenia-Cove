'use client';

import { useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { Reservation, ReservationException } from '../../../features/reservations/preview-data';
import { toRegisterEntry, type RegisterView } from '../../../features/reservations/register-data';
import { ReservationDialog } from '../../../features/reservations/reservation-dialog';
import { PaymentDialog, ReservationExceptionDialog, StayActionDialog } from '../../../features/reservations/reservation-operation-dialogs';
import { useReservationPreview } from '../../../features/reservations/reservation-preview';
import type { ReservationDraft } from '../../../features/reservations/workspace';
import layout from '../staff-page.module.css';
import { BookingRegister, type QueueAction } from './booking-register';
import { ReservationActivity } from './reservation-activity';
import { ReservationDetails } from './reservation-details';
import { emptyFilters, ReservationFilters, type ReservationFilterValues } from './reservation-filters';
import styles from './reservations-layout.module.css';
import { useReservationPanelMotion } from './use-reservation-panel-motion';

type Operation = { action: QueueAction | ReservationException; reference: string; fromQueue: boolean };

const exceptionNotices = {
  cancel: 'Preview reservation cancelled',
  'no-show': 'Preview no-show recorded',
  'undo-check-in': 'Preview check-in undone',
};

export function ReservationsBoard({ propertyDate }: { propertyDate: string }) {
  const { enabled, workspace, dismissSaveNotice, showSaveNotice } = useReservationPreview();
  const reservations = useStore(workspace, (state) => state.reservations);
  const entries = useMemo(() => reservations.map(toRegisterEntry), [reservations]);
  const [filters, setFilters] = useState(emptyFilters);
  const [view, setView] = useState<RegisterView>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedReference, setSelectedReference] = useState<string | null>(null);
  const [editingReservation, setEditingReservation] = useState<Reservation>();
  const [operation, setOperation] = useState<Operation>();
  const detailsPanel = useRef<HTMLDivElement>(null);
  const { railRef, capturePanels } = useReservationPanelMotion();
  const selectedReservation = reservations.find(({ reference }) => reference === selectedReference);
  const operationReservation = reservations.find(({ reference }) => reference === operation?.reference);
  const operationAction = operation?.action;

  function changePage(page: number) {
    if (selectedReservation) capturePanels();
    setCurrentPage(page);
    setSelectedReference(null);
  }

  function changeFilters(nextFilters: ReservationFilterValues) {
    setFilters(nextFilters);
    changePage(1);
  }

  function changeView(next: RegisterView) {
    setView(next);
    changeFilters({ ...emptyFilters, search: filters.search });
  }

  function selectReservation(reference: string | null) {
    if (reference !== selectedReference) capturePanels();
    setSelectedReference(reference);
    const panel = detailsPanel.current;
    if (!reference || !panel || getComputedStyle(panel).getPropertyValue('--reservations-stacked').trim() !== '1') return;

    requestAnimationFrame(() => {
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'start' });
    });
  }

  function saveEditedReservation(draft: ReservationDraft) {
    if (!editingReservation) return 'Select a reservation to edit.';

    const discardMotion = capturePanels();
    const problem = workspace.getState().updateReservation(editingReservation.reference, draft);
    if (problem) {
      discardMotion();
      return problem;
    }

    setEditingReservation(undefined);
    showSaveNotice('Preview reservation updated');
  }

  function editSelectedReservation() {
    dismissSaveNotice();
    setEditingReservation(selectedReservation);
  }

  function openOperation(action: Operation['action']) {
    if (!selectedReservation) return;
    dismissSaveNotice();
    setOperation({ action, reference: selectedReservation.reference, fromQueue: false });
  }

  function openQueueOperation(reference: string, action: QueueAction) {
    if (reference !== selectedReference) capturePanels();
    setSelectedReference(reference);
    dismissSaveNotice();
    setOperation({ action, reference, fromQueue: true });
  }

  function saveOperation(change: () => string | undefined, notice: string) {
    const discardMotion = capturePanels();
    const problem = change();
    if (problem) {
      discardMotion();
      return problem;
    }

    setOperation(undefined);
    showSaveNotice(notice);
    requestAnimationFrame(() => {
      const target = operation?.fromQueue ? document.getElementById('booking-register-heading') : detailsPanel.current;
      target?.focus({ preventScroll: true });
    });
  }

  return (
    <div className={`${layout.grid} ${styles.board}`}>
      <ReservationFilters propertyDate={propertyDate} filters={filters} onChange={changeFilters} queue={view !== 'all'} />
      <BookingRegister entries={entries} showSamples={enabled} filters={filters} propertyDate={propertyDate}
        view={view} onViewChange={changeView} onQueueAction={openQueueOperation}
        currentPage={currentPage} onPageChange={changePage}
        selectedReference={selectedReservation?.reference ?? null} onSelectionChange={selectReservation} />
      <div className={styles.related} ref={railRef}>
        <ReservationDetails reservation={selectedReservation} propertyDate={propertyDate} panelRef={detailsPanel} onEdit={editSelectedReservation}
          onStayAction={openOperation} onPayment={() => openOperation('payment')} onException={openOperation} />
        <ReservationActivity reservation={selectedReservation} />
      </div>
      {editingReservation ? (
        <ReservationDialog reservation={editingReservation} propertyDate={propertyDate} reservations={reservations}
          onCancel={() => setEditingReservation(undefined)} onSave={saveEditedReservation} />
      ) : null}
      {operation && operationReservation && operationAction ? (operationAction === 'payment' ? (
        <PaymentDialog reservation={operationReservation} onClose={() => setOperation(undefined)}
          onSave={(amount, reference) => saveOperation(
            () => workspace.getState().recordPayment(operation.reference, amount, reference), 'Preview payment recorded',
          )} />
      ) : operationAction === 'check-in' || operationAction === 'check-out' ? (
        <StayActionDialog reservation={operationReservation} action={operationAction} onClose={() => setOperation(undefined)}
          onConfirm={(payment) => saveOperation(
            () => workspace.getState().recordStayAction(operation.reference, operationAction, payment),
            operationAction === 'check-in' ? 'Preview check-in recorded' : 'Preview checkout recorded',
          )} />
      ) : (
        <ReservationExceptionDialog reservation={operationReservation} action={operationAction} onClose={() => setOperation(undefined)}
          onConfirm={() => saveOperation(
            () => workspace.getState().recordException(operation.reference, operationAction), exceptionNotices[operationAction],
          )} />
      )) : null}
    </div>
  );
}
