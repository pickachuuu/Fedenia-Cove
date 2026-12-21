// Keep the select as the form value for reset, room navigation and browser history.
export function setupStayFilter(select: HTMLSelectElement, signal: AbortSignal) {
  const root = select.parentElement!;
  const trigger = root.querySelector('button')!;
  const value = trigger.querySelector('.value')!;
  const menu = root.querySelector('ul')!;
  const choices = menu.getElementsByTagName('li');
  let active = -1;

  function sync() {
    value.textContent = select.selectedOptions[0]?.text ?? '';
    Array.from(choices).forEach((choice, i) => choice.setAttribute('aria-selected', String(i === select.selectedIndex)));
  }

  function highlight(index: number, scroll = true) {
    choices[active]?.classList.remove('active');
    active = index;
    const choice = choices[index];
    choice.classList.add('active');
    trigger.setAttribute('aria-activedescendant', choice.id);
    if (scroll) choice.scrollIntoView({ block: 'nearest' });
  }

  function position() {
    if (menu.hidden) return;
    const rect = trigger.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    const availableTop = rect.top - (parseFloat(select.form?.style.top ?? "") || 0);
    const above = below < menu.scrollHeight + 24 && availableTop > below;
    menu.classList.toggle('above', above);
    menu.style.maxHeight = Math.max(48, (above ? availableTop : below) - 24) + 'px';
  }

  function open() {
    trigger.focus({ preventScroll: true });
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    position();
    highlight(Math.max(0, select.selectedIndex));
    window.addEventListener('resize', position, { signal });
    window.addEventListener('scroll', position, { signal });
  }

  function close() {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    window.removeEventListener('resize', position);
    window.removeEventListener('scroll', position);
  }

  function pick(index: number) {
    close();
    select.selectedIndex = index;
    select.dispatchEvent(new Event('input', { bubbles: true }));
  }

  trigger.addEventListener('click', () => menu.hidden ? open() : close());
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !root.contains(event.target as Node)) close();
  }, { signal });
  root.addEventListener('focusout', event => {
    if (event.relatedTarget && !root.contains(event.relatedTarget as Node)) close();
  });
  function indexOf(target: EventTarget | null) {
    return target instanceof Element ? Array.from(choices).findIndex(choice => choice.contains(target)) : -1;
  }
  menu.addEventListener('pointermove', event => {
    const index = indexOf(event.target);
    if (event.pointerType === 'mouse' && index >= 0) highlight(index, false);
  });
  menu.addEventListener('mousedown', event => event.preventDefault());
  menu.addEventListener('click', event => {
    const index = indexOf(event.target);
    if (index >= 0) pick(index);
  });
  trigger.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey) return;
    const { key } = event;
    if (key === 'Tab' || key === 'Escape') {
      if (!menu.hidden && key === 'Escape') event.preventDefault();
      close();
      return;
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (menu.hidden) open();
      else pick(active);
      return;
    }
    const match = Array.from(choices).findIndex(choice => choice.textContent.trim().toLowerCase().startsWith(key.toLowerCase()));
    if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(key) && (key.length !== 1 || match < 0)) return;
    event.preventDefault();
    if (menu.hidden) open();
    const last = choices.length - 1;
    if (key === 'Home') highlight(0);
    else if (key === 'End') highlight(last);
    else if (key === 'ArrowDown') highlight(Math.min(last, active + 1));
    else if (key === 'ArrowUp') highlight(Math.max(0, active - 1));
    else highlight(match);
  });
  return { sync, close };
}
