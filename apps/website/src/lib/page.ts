// Astro runs bundled scripts once. Mount on first import and on subsequent
// visits, disposing page-specific observers and listeners before each swap.
export function onPage(selector: string, setup: (signal: AbortSignal) => void) {
  function mount() {
    if (!document.querySelector(selector)) return;
    const controller = new AbortController();
    document.addEventListener('astro:before-swap', () => controller.abort(), { once: true });
    setup(controller.signal);
  }
  document.addEventListener('astro:after-swap', mount);
  mount();
}
