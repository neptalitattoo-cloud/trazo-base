import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Size } from "../crop";
import {
  grayscale,
  orderCorners,
  validQuad,
  type GrayFrame,
} from "./detection";
import { type Point, type Quad } from "./homography";
import { cameraMapping, planeAspect, projectPlane } from "./projection";
import {
  WebSurfaceTracker,
  type SurfaceMode,
  type SurfacePose,
  type SurfaceTracker,
} from "./surfaceTracker";

type View = SurfacePose & { frame: Size; video: Size; aspect: number };
const searching: SurfacePose = {
  status: "searching",
  quad: null,
  uncertain: false,
};

export function useSurface(
  video: RefObject<HTMLVideoElement | null>,
  mode: SurfaceMode | null,
  zoom: number,
) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [view, setView] = useState<View>();
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState<Point[] | null>(null);
  const manual = useRef<Point[] | null>(null);
  const tracker = useRef<SurfaceTracker | null>(null);
  const lastFrame = useRef<GrayFrame | null>(null);

  function edit(points: Point[] | null) {
    manual.current = points;
    setEditing(points);
  }
  function reset() {
    tracker.current?.reset();
    edit(null);
    setView((prev) => prev && { ...prev, ...searching, aspect: 0 });
  }

  useLayoutEffect(() => {
    const node = stage.current,
      player = video.current;
    setView(undefined);
    setFailure(false);
    edit(null);
    if (!node || !player || !mode) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(node);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      setFailure(true);
      observer.disconnect();
      return;
    }
    const session: SurfaceTracker = new WebSurfaceTracker(mode);
    tracker.current = session;
    let request = 0,
      last = -Infinity;
    let source: Size = { width: 0, height: 0 };
    const tick = (now: number) => {
      request = requestAnimationFrame(tick);
      if (
        now - last < 55 ||
        document.hidden ||
        player.readyState < 2 ||
        !player.videoWidth
      )
        return;
      last = now;
      try {
        const { videoWidth: width, videoHeight: height } = player;
        if (width !== source.width || height !== source.height) {
          source = { width, height };
          const ratio = Math.min(1, 416 / Math.max(width, height));
          canvas.width = Math.round(width * ratio);
          canvas.height = Math.round(height * ratio);
          // Un giro del teléfono puede cambiar las dimensiones del vídeo.
          // Conserva la referencia y la proporción del plano para relocalizar.
          edit(null);
        }
        ctx.drawImage(player, 0, 0, canvas.width, canvas.height);
        const frame = grayscale(
          ctx.getImageData(0, 0, canvas.width, canvas.height),
        );
        lastFrame.current = frame;
        if (manual.current !== null) return;
        const pose = session.update(frame);
        const videoSize = source;
        setView((prev) => {
          if (
            prev?.video === videoSize &&
            prev.quad === pose.quad &&
            prev.status === pose.status &&
            prev.uncertain === pose.uncertain
          )
            return prev;
          return {
            ...pose,
            video: videoSize,
            frame: { width: frame.width, height: frame.height },
            aspect: prev?.aspect || (pose.quad ? planeAspect(pose.quad) : 0),
          };
        });
      } catch {
        // Si el navegador no deja leer los fotogramas, el modo libre sigue disponible.
        setFailure(true);
        cancelAnimationFrame(request);
      }
    };
    request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      lastFrame.current = null;
      tracker.current = null;
    };
  }, [mode, video, retry]);

  const mapping =
    view && size.width && size.height
      ? cameraMapping(view.frame, view.video, size, zoom)
      : null;
  const quad = view?.quad;
  const plane =
    quad && mapping && !editing
      ? projectPlane(quad.map(mapping.toStage) as Quad, view.aspect, size)
      : null;
  const recovering = !!view?.aspect && !quad && !editing;
  const marking = mode === "marks" && !recovering && (!quad || !!editing);
  const points = editing ?? [];
  const ordered = points.length === 4 ? orderCorners(points) : null;
  const valid = ordered && validQuad(ordered, 200);

  function putPoint(clientX: number, clientY: number, index = points.length) {
    if (!mapping || !stage.current || index > 3) return;
    const rect = stage.current.getBoundingClientRect();
    const p = mapping.toFrame({
      x: Math.min(rect.width, Math.max(0, clientX - rect.left)),
      y: Math.min(rect.height, Math.max(0, clientY - rect.top)),
    });
    const updated = [...points];
    updated[index] = p;
    edit(updated);
  }
  function fix() {
    if (!valid || !lastFrame.current || !tracker.current || !view) return;
    const pose = tracker.current.anchor(lastFrame.current, ordered);
    setView({ ...view, ...pose, aspect: planeAspect(ordered) });
    edit(null);
  }
  return {
    stage,
    plane,
    marking,
    recovering,
    failure,
    reset: failure ? () => setRetry((n) => n + 1) : reset,
    putPoint,
    fix,
    valid,
    status: view?.status ?? "searching",
    uncertain: !!view?.uncertain,
    turnAround: () => {
      const quad = tracker.current?.turnAround();
      if (quad) setView((prev) => prev && { ...prev, quad });
    },
    points: mapping ? points.map(mapping.toStage) : [],
    outline: mapping ? (ordered ?? points).map(mapping.toStage) : [],
    editCorners: () =>
      edit(quad && mapping && quad.every(mapping.visible) ? [...quad] : []),
  };
}
