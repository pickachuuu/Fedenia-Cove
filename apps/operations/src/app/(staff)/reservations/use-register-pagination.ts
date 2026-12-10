import { useLayoutEffect, useRef, useState } from 'react';
import type { RegisterView } from '../../../features/reservations/register-data';
import { availableStaffPanelHeight } from '../staff-viewport';

const maxPageSize = 8;

export function useRegisterPagination(view: RegisterView) {
  const cardRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pageSize, setPageSize] = useState(maxPageSize);

  useLayoutEffect(() => {
    const card = cardRef.current;
    const scroll = scrollRef.current;
    if (!card || !scroll) return;

    const heading = scroll.querySelector('thead');
    const filters = card.querySelector('[role="search"]');

    const fitRows = () => {
      const rowSize = parseFloat(getComputedStyle(scroll).getPropertyValue('--register-row-rem')) *
        parseFloat(getComputedStyle(document.documentElement).fontSize);
      const headingSize = heading?.getBoundingClientRect().height ?? 0;
      const cardChrome = card.getBoundingClientRect().height - scroll.getBoundingClientRect().height;
      const cardSize = Math.max(availableStaffPanelHeight(card), Math.ceil(cardChrome + headingSize + rowSize));

      card.style.setProperty('--register-height', `${cardSize}px`);
      setPageSize(Math.max(1, Math.min(maxPageSize, Math.floor((cardSize - cardChrome - headingSize) / rowSize))));
    };

    const observer = new ResizeObserver(fitRows);
    observer.observe(card);
    observer.observe(scroll);
    if (heading) observer.observe(heading);
    if (filters) observer.observe(filters);
    window.addEventListener('resize', fitRows);
    fitRows();

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitRows);
    };
  }, [view]);

  return { cardRef, scrollRef, pageSize };
}
