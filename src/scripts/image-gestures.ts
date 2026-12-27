type Point = { clientX: number; clientY: number };

function fingers(a: Point, b: Point) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  };
}

export function imageGestures(
  stage: HTMLElement,
  image: HTMLImageElement,
  isZoomed: () => boolean,
  zoom: (active: boolean, width?: number) => void,
  navigate: (step: number) => void,
) {
  let drag: { x: number; y: number; left: number; top: number } | undefined;
  let pinch: { distance: number; width: number; fit: number; u: number; v: number } | undefined;
  let moved = false;
  let canSwipe = false;

  function reset() {
    drag = pinch = undefined;
    canSwipe = moved = false;
  }

  function startDrag(touch: Touch) {
    drag = { x: touch.clientX, y: touch.clientY, left: stage.scrollLeft, top: stage.scrollTop };
  }

  function start(event: TouchEvent) {
    const touches = event.touches;
    if (touches.length === 1) {
      reset();
      if ((event.target as Element).closest('button')) return;
      startDrag(touches[0]);
      canSwipe = !isZoomed();
      return;
    }
    canSwipe = false;
    moved = true;
    drag = pinch = undefined;
    if (touches.length !== 2 || !image.naturalWidth) return;
    const center = fingers(touches[0], touches[1]);
    const rect = image.getBoundingClientRect();
    if (!rect.width || !rect.height || !center.distance) return;
    pinch = {
      distance: center.distance,
      width: rect.width,
      fit: Math.min(
        image.naturalWidth,
        stage.clientWidth,
        stage.clientHeight * image.naturalWidth / image.naturalHeight,
      ),
      u: (center.x - rect.left) / rect.width,
      v: (center.y - rect.top) / rect.height,
    };
  }

  function move(event: TouchEvent) {
    const touches = event.touches;
    if (pinch && touches.length === 2) {
      event.preventDefault();
      const center = fingers(touches[0], touches[1]);
      const limit = Math.max(pinch.width, pinch.fit * 5);
      const width = Math.min(limit, pinch.width * center.distance / pinch.distance);
      zoom(width > pinch.fit + 1, width);
      // Keep the same image point beneath the fingers as the scrollable area grows.
      const rect = image.getBoundingClientRect();
      stage.scrollLeft += rect.left + pinch.u * rect.width - center.x;
      stage.scrollTop += rect.top + pinch.v * rect.height - center.y;
    } else if (drag && touches.length === 1) {
      const dx = touches[0].clientX - drag.x;
      const dy = touches[0].clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      moved = true;
      event.preventDefault();
      if (isZoomed()) {
        stage.scrollLeft = drag.left - dx;
        stage.scrollTop = drag.top - dy;
      }
    }
  }

  function end(event: TouchEvent) {
    if (moved && event.cancelable) event.preventDefault();
    if (event.touches.length) {
      pinch = undefined;
      canSwipe = false;
      if (event.touches.length === 1) startDrag(event.touches[0]);
      return;
    }
    const origin = drag;
    const swipe = canSwipe && !isZoomed();
    reset();
    if (!origin || !swipe) return;
    const dx = event.changedTouches[0].clientX - origin.x;
    const dy = event.changedTouches[0].clientY - origin.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      event.preventDefault();
      navigate(dx < 0 ? 1 : -1);
    }
  }

  stage.addEventListener('touchstart', start, { passive: true });
  stage.addEventListener('touchmove', move, { passive: false });
  stage.addEventListener('touchend', end, { passive: false });
  stage.addEventListener('touchcancel', reset);
  return {
    reset,
    dispose() {
      stage.removeEventListener('touchstart', start);
      stage.removeEventListener('touchmove', move);
      stage.removeEventListener('touchend', end);
      stage.removeEventListener('touchcancel', reset);
    },
  };
}
