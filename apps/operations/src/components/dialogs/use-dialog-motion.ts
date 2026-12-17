import { useCallback, useLayoutEffect, useRef } from 'react';

const timing = { duration: 260, easing: 'cubic-bezier(.2,.7,.3,1)' };

export function useDialogMotion() {
  const dialog = useRef<HTMLElement | null>(null);
  const height = useRef(0);
  const resize = useRef<Animation | undefined>(undefined);

  const attach = useCallback((form: HTMLFormElement | null) => {
    const node = form?.parentElement ?? null;
    dialog.current = node;
    if (!node) return;
    // Track the resting height, including changes to the viewport or font metrics.
    const observer = new ResizeObserver(() => {
      if (resize.current?.playState !== 'running') height.current = node.offsetHeight;
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      resize.current?.cancel();
      dialog.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    // Measure the natural layout before paint. Resume interrupted transitions
    // from the visible height so rapid tab changes don't jump to the old target.
    const from = resize.current?.playState === 'running' ? node.offsetHeight : height.current;
    resize.current?.cancel();
    const to = node.offsetHeight;
    height.current = to;
    if (!from || Math.abs(from - to) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    resize.current = node.animate({ height: [from + 'px', to + 'px'] }, timing);
  });

  return attach;
}
