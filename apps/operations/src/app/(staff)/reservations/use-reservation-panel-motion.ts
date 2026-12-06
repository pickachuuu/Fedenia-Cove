import { useLayoutEffect, useRef } from 'react';
import styles from './reservations-layout.module.css';

const motionId = 'reservation-panel-layout';
const timing = { id: motionId, duration: 260, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' };

function measurePanels(rail: HTMLDivElement) {
  const railTop = rail.getBoundingClientRect().top;
  return Array.from(rail.querySelectorAll(`.${styles.panelSurface}`)).flatMap((surface) => {
    const card = surface.parentElement;
    if (!card) return [];

    const { top, height } = surface.getBoundingClientRect();
    return [{ surface, card, top: top - railTop, height }];
  });
}

export function useReservationPanelMotion() {
  const railRef = useRef<HTMLDivElement>(null);
  const before = useRef<ReturnType<typeof measurePanels>>([]);

  function capturePanels() {
    const rail = railRef.current;
    before.current = rail && !matchMedia('(prefers-reduced-motion: reduce)').matches ? measurePanels(rail) : [];
    return () => { before.current = []; };
  }

  useLayoutEffect(() => {
    const rail = railRef.current;
    const previous = before.current;
    before.current = [];
    if (!rail || !previous.length) return;

    rail.getAnimations({ subtree: true }).filter(({ id }) => id === motionId).forEach((animation) => animation.cancel());

    for (const panel of measurePanels(rail)) {
      const old = previous.find(({ card }) => card === panel.card);
      if (!old || panel.height === 0) continue;
      const shift = old.top - panel.top;
      const growth = panel.height - old.height;

      // Reveal any new content below the old edge as the surface grows.
      const clipping = [];
      if (growth > 0.5) {
        const oldBottom = panel.surface.getBoundingClientRect().bottom - growth;
        for (const section of panel.card.querySelectorAll(':scope > [data-slot="card-content"], :scope > [data-slot="card-footer"]')) {
          const inset = section.getBoundingClientRect().bottom - oldBottom;
          if (inset > 0.5) clipping.push({ section, inset });
        }
      }

      // Motion leaves the grid at its final size so history can fit its rows immediately.
      if (Math.abs(shift) > 0.5) {
        panel.card.animate({ transform: [`translateY(${shift}px)`, 'none'] }, timing);
      }
      if (Math.abs(growth) > 0.5) {
        panel.surface.animate({ transform: [`scaleY(${old.height / panel.height})`, 'none'] }, timing);
      }
      for (const { section, inset } of clipping) {
        section.animate({ clipPath: [`inset(0 0 ${inset}px 0)`, 'inset(0)'] }, timing);
      }
    }
  });

  return { railRef, capturePanels };
}
