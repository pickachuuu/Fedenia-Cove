import Lenis from 'lenis';

// The homepage drives Lenis with GSAP. Other pages use the browser's frame loop.
export function createSmoothScroll(autoRaf: boolean) {
  return new Lenis({
    autoRaf,
    lerp: 0.11,
    syncTouch: false,
    allowNestedScroll: true,
    prevent: node => node.matches('dialog, textarea, select, [role="dialog"], [role="listbox"], [role="menu"], [role="grid"]'),
  });
}
