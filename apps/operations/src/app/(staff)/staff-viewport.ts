export function availableStaffPanelHeight(panel: HTMLElement) {
  const page = panel.closest('section');
  const inset = page ? parseFloat(getComputedStyle(page).paddingBlockEnd) : 0;
  const top = panel.getBoundingClientRect().top + window.scrollY;
  return Math.max(0, Math.floor(document.documentElement.clientHeight - top - inset));
}

// Changing the observed panel's own height during ResizeObserver delivery can
// cause WebKit to drop notifications. Batch subsequent writes into the next frame.
export function fitStaffPanel(panel: HTMLElement, property: string) {
  let frame = 0;
  const fit = () => {
    const height = `${availableStaffPanelHeight(panel)}px`;
    if (panel.style.getPropertyValue(property) !== height) panel.style.setProperty(property, height);
  };
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  };
  fit();
  const observer = new ResizeObserver(schedule);
  observer.observe(panel);
  window.addEventListener('resize', schedule);
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', schedule);
    cancelAnimationFrame(frame);
  };
}
