import { useLayoutEffect, useRef } from 'react';
import { availableStaffPanelHeight } from '../staff-viewport';

export function useRegisterHeight() {
  const cardRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const fitCard = () => card.style.setProperty('--register-height', `${availableStaffPanelHeight(card)}px`);
    const observer = new ResizeObserver(fitCard);
    observer.observe(card);
    window.addEventListener('resize', fitCard);
    fitCard();

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitCard);
    };
  }, []);

  return cardRef;
}
