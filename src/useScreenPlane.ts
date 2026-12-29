import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { resizeNotice } from "./tracing";
import type { Point } from "./crop";

function measure(stage: HTMLElement) {
  return {
    width: stage.clientWidth,
    height: stage.clientHeight,
    left: stage.offsetLeft,
    top: stage.offsetTop,
    roomWidth: stage.parentElement!.clientWidth,
    roomHeight: stage.parentElement!.clientHeight,
  };
}

// El tamaño de la lámina se fija en píxeles al empezar. En pantalla completa
// también se conserva su centro físico mientras no cambie la orientación.
export function screenPlane(
  base: ReturnType<typeof measure>,
  current: ReturnType<typeof measure>,
) {
  const { width, height } = base;
  const rotated =
    current.roomWidth > current.roomHeight !== base.roomWidth > base.roomHeight;
  const left = rotated
    ? (current.width - width) / 2
    : base.left - current.left + (current.roomWidth - base.roomWidth) / 2;
  const top = rotated
    ? (current.height - height) / 2
    : base.top - current.top + (current.roomHeight - base.roomHeight) / 2;
  return {
    style: { width, height, left, top },
    aspect: width / height,
    toPlane: ({ x, y }: Point) => ({
      x: ((x + 0.5) * current.width - left) / width - 0.5,
      y: ((y + 0.5) * current.height - top) / height - 0.5,
    }),
  };
}

export function useScreenPlane(
  stage: RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  const base = useRef<ReturnType<typeof measure> | null>(null);
  const [plane, setPlane] = useState<ReturnType<typeof screenPlane>>();
  const [notice, setNotice] = useState(false);
  useLayoutEffect(() => {
    const node = stage.current;
    if (!node || !enabled) {
      base.current = null;
      setPlane(undefined);
      setNotice(false);
      return;
    }
    let timer: number;
    function resize() {
      const current = measure(node!);
      if (!current.width || !current.height) return;
      base.current ??= current;
      setPlane(screenPlane(base.current, current));
      clearTimeout(timer);
      setNotice(resizeNotice(base.current, current));
      timer = window.setTimeout(() => setNotice(false), 6000);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [enabled, stage]);
  function refit() {
    const size = measure(stage.current!);
    base.current = size;
    setPlane(screenPlane(size, size));
    setNotice(false);
  }
  return { plane, notice, refit };
}
