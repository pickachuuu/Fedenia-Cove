import { useLayoutEffect, useRef } from 'react';
import { fitStaffPanel } from '../staff-viewport';

export function useRegisterHeight() {
  const cardRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (card) return fitStaffPanel(card, '--register-height');
  }, []);

  return cardRef;
}
