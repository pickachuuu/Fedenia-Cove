// Project the two ends of the opening separately. The rear edge starts
// 0.92 / 1.06 as wide as the front, matching the plaster frame in resort.css.
export function enterRoom(frame: HTMLElement, photo: HTMLImageElement, href: string) {
  const rect = frame.getBoundingClientRect();
  if (!photo.naturalWidth || rect.bottom <= 0 || rect.top >= innerHeight ||
      matchMedia('(prefers-reduced-motion: reduce)').matches) return false;

  // Freeze the visible view for the duration of this camera move.
  const view = document.createElement('canvas');
  view.width = photo.naturalWidth;
  view.height = photo.naturalHeight;
  const snapshot = view.getContext('2d');
  if (!snapshot) return false;
  snapshot.drawImage(photo, 0, 0);

  const layer = document.createElement('canvas');
  const ctx = layer.getContext('2d');
  if (!ctx) return false;
  const w = innerWidth, h = innerHeight;
  // Paint the entire photograph, including the portion outside the viewport.
  // The browser can then capture this same surface for the gallery transition.
  const endScale = Math.max(w / view.width, h / view.height);
  const fullWidth = view.width * endScale, fullHeight = view.height * endScale;
  const offsetX = (fullWidth - w) / 2, offsetY = (fullHeight - h) / 2;
  const pixelRatio = Math.min(devicePixelRatio, 2, 4096 / Math.max(fullWidth, fullHeight));
  layer.width = Math.ceil(fullWidth * pixelRatio);
  layer.height = Math.ceil(fullHeight * pixelRatio);
  ctx.scale(layer.width / fullWidth, layer.height / fullHeight);
  ctx.translate(offsetX, offsetY);
  layer.style.cssText = 'position:fixed;z-index:100;view-transition-name:room-photo;max-width:none';
  Object.assign(layer.style, {
    width: fullWidth + 'px', height: fullHeight + 'px',
    left: -offsetX + 'px', top: -offsetY + 'px',
  });
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);

  const width = rect.width;
  const startX = rect.left + width / 2;
  const startY = rect.top + rect.height / 2;
  const depth = 1.06 / 0.92 - 1;
  const startScale = Math.max(width * 0.92 / view.width, (rect.height - width * 0.08) / view.height);
  const start = performance.now();
  const cleanup = () => layer.remove();
  // Keep the outgoing frame intact during navigation. Clear it on Back.
  window.addEventListener('pagehide', event => {
    if (event.persisted) window.addEventListener('pageshow', cleanup, { once: true });
  }, { once: true });
  const smooth = (value: number) => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
  };

  function draw(context: CanvasRenderingContext2D, elapsed: number) {
    const t = smooth(elapsed / 1150);
    const travel = t * 1.32;
    // Keep the room and both edges on one sightline. Only their depth differs.
    const align = smooth(t * 1.55);
    const cx = startX + (w / 2 - startX) * align;
    const cy = startY + (h / 2 - startY) * align;
    function opening(distance: number) {
      const scale = 1 / Math.max(0.025, distance - travel);
      const radius = width * 0.53 * scale;
      const top = cy - (rect.height / 2 + width * 0.03) * scale;
      const bottom = cy + (rect.height / 2 + width * 0.03) * scale;
      const path = new Path2D();
      path.arc(cx, top + radius, radius, Math.PI, 2 * Math.PI);
      path.lineTo(cx + radius, bottom);
      path.lineTo(cx - radius, bottom);
      path.closePath();
      return { path, radius, top, bottom };
    }
    const front = opening(1);
    const rear = opening(1 + depth);
    context.clearRect(0, 0, w, h);
    context.save();
    context.globalAlpha = smooth(elapsed / 180);
    context.fillStyle = '#fcfaf5';
    context.fillRect(0, 0, w, h);
    context.restore();

    // The reveal is lit from the right, with a shaded crown and sill.
    const wall = context.createLinearGradient(cx - front.radius, 0, cx + front.radius, 0);
    wall.addColorStop(0, '#c9c3b9');
    wall.addColorStop(0.55, '#ded9cd');
    wall.addColorStop(1, '#fffef9');
    context.fillStyle = wall;
    context.fill(front.path);
    context.save();
    context.clip(front.path);
    const shade = context.createLinearGradient(0, front.top, 0, rear.top + rear.radius);
    shade.addColorStop(0, 'rgba(72,55,30,.32)');
    shade.addColorStop(1, 'rgba(72,55,30,0)');
    context.fillStyle = shade;
    context.fillRect(0, 0, w, h);
    const sill = context.createLinearGradient(0, rear.bottom, 0, front.bottom);
    sill.addColorStop(0, '#e4e0d6');
    sill.addColorStop(1, '#fffdf6');
    context.fillStyle = sill;
    context.beginPath();
    context.moveTo(cx - rear.radius, rear.bottom);
    context.lineTo(cx + rear.radius, rear.bottom);
    context.lineTo(cx + front.radius, front.bottom);
    context.lineTo(cx - front.radius, front.bottom);
    context.fill();

    // Keep the room on its own plane, uncovering the sides of the original
    // photograph while the arch passes out of sight.
    context.clip(rear.path);
    const reveal = smooth(t * 1.45);
    const scale = Math.max(startScale + (endScale - startScale) * reveal,
      Math.min(endScale, (rear.bottom - rear.top) / view.height));
    const iw = view.width * scale, ih = view.height * scale;
    context.drawImage(view, cx - iw / 2, cy - ih / 2, iw, ih);
    context.restore();
  }

  function animate(now: number) {
    const elapsed = now - start;
    if (elapsed < 1150) {
      draw(ctx!, elapsed);
      requestAnimationFrame(animate);
      return;
    }
    ctx!.drawImage(view, -offsetX, -offsetY, fullWidth, fullHeight);
    requestAnimationFrame(() => {
      window.setTimeout(cleanup, 4000);
      location.assign(href);
    });
  }
  requestAnimationFrame(animate);
  return true;
}
