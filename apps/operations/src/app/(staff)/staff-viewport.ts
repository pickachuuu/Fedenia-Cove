export function availableStaffPanelHeight(panel: HTMLElement) {
  const page = panel.closest('section');
  const inset = page ? parseFloat(getComputedStyle(page).paddingBlockEnd) : 0;
  const top = panel.getBoundingClientRect().top + window.scrollY;
  return Math.max(0, Math.floor(document.documentElement.clientHeight - top - inset));
}
