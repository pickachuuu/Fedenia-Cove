import { useEffect, useRef, useState } from 'react';
import { CloudShader } from './ui/cloud-shader';

export default function HeroClouds() {
  const surface = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const cloudLayer = surface.current?.closest('.hero-clouds');
    if (!cloudLayer) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false;
    const updateVisibility = () => {
      const visible = inView && !document.hidden && !reducedMotion.matches;
      if (visible) setStarted(true);
      setVisible(visible);
    };

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      updateVisibility();
    });
    observer.observe(cloudLayer);
    document.addEventListener('visibilitychange', updateVisibility);
    reducedMotion.addEventListener('change', updateVisibility);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', updateVisibility);
      reducedMotion.removeEventListener('change', updateVisibility);
    };
  }, []);

  return (
    <div ref={surface} className="hero-cloud-surface">
      {started ? (
        <CloudShader
          className="min-h-0"
          speed={0.18}
          paused={!visible}
          count={2}
          cloudColor="#eef5ff"
          skyTopColor="#000"
          skyBottomColor="#000"
        />
      ) : null}
    </div>
  );
}
