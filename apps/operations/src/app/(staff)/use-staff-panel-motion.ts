import { useLayoutEffect, useRef } from 'react';
import styles from './staff-page.module.css';

const motionId = 'staff-panel-layout';
const timing = { id: motionId, duration: 260, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' };

function measurePanels(container: HTMLDivElement) {
  const containerTop = container.getBoundingClientRect().top;
  return Array.from(container.querySelectorAll(`.${styles.panelSurface}`)).flatMap((surface) => {
    const card = surface.parentElement;
    if (!card) return [];

    const { top, height } = surface.getBoundingClientRect();
    return [{ surface, card, top: top - containerTop, height }];
  });
}

export function useStaffPanelMotion() {
  const containerRef = useRef<HTMLDivElement>(null);
  const before = useRef<ReturnType<typeof measurePanels>>([]);

  function capturePanels() {
    const container = containerRef.current;
    before.current = container && !matchMedia('(prefers-reduced-motion: reduce)').matches ? measurePanels(container) : [];
    return () => { before.current = []; };
  }

  useLayoutEffect(() => {
    const container = containerRef.current;
    const previous = before.current;
    before.current = [];
    if (!container || !previous.length) return;

    container.getAnimations({ subtree: true }).filter(({ id }) => id === motionId).forEach((animation) => animation.cancel());

    for (const panel of measurePanels(container)) {
      const old = previous.find(({ card }) => card === panel.card);
      if (!old || panel.height === 0) continue;
      const shift = old.top - panel.top;
      const growth = panel.height - old.height;

      // Reveal any new content below the old edge as the surface grows.
      const clipping = [];
      if (growth > 0.5) {
        const oldBottom = panel.surface.getBoundingClientRect().bottom - growth;
        for (const section of panel.card.querySelectorAll(
          ':scope > :is([data-slot="card-content"], [data-slot="card-footer"], [data-panel-reveal])',
        )) {
          const inset = section.getBoundingClientRect().bottom - oldBottom;
          if (inset > 0.5) clipping.push({ section, inset });
        }
      }

      // Lay out the grid at its final size so content can use its final dimensions immediately.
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

  return { containerRef, capturePanels };
}
