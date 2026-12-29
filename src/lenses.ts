type CameraCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
  focusDistance?: { min: number; max: number };
};
type CameraSettings = MediaTrackSettings & {
  zoom?: number;
  focusMode?: string;
  focusDistance?: number;
};

function limits(track: MediaStreamTrack) {
  try {
    return (track.getCapabilities?.() as CameraCapabilities | undefined)?.zoom;
  } catch {
    return undefined;
  }
}

export function supportsWideZoom(track: MediaStreamTrack) {
  return (limits(track)?.min ?? 1) <= 0.6;
}

export async function nativeZoom(track: MediaStreamTrack, zoom: number) {
  const current = () => {
    try {
      return (track.getSettings?.() as CameraSettings | undefined)?.zoom;
    } catch {
      return undefined;
    }
  };
  try {
    const range = limits(track);
    if (!range) return 1;
    const target = Math.min(range.max, Math.max(range.min, zoom));
    if (current() === target) return target;
    await track.applyConstraints({
      advanced: [{ zoom: target } as MediaTrackConstraintSet],
    });
    // Una restricción avanzada se puede ignorar sin rechazar la promesa.
    return current() ?? target;
  } catch {
    return current() ?? 1;
  }
}

// Congela la distancia que eligió la cámara al enfocar el papel. Nunca
// inventes una distancia si el navegador solo permite enfocar una vez.
export async function lockFocus(track: MediaStreamTrack) {
  try {
    const caps = track.getCapabilities?.() as CameraCapabilities | undefined;
    const modes = caps?.focusMode;
    if (!modes?.length) return;
    const current = track.getSettings?.() as CameraSettings | undefined;
    const previous = current?.focusMode ?? "continuous";
    if (previous !== "continuous") return;
    const distance = current?.focusDistance;
    const range = caps?.focusDistance;
    const manual =
      modes.includes("manual") &&
      range &&
      distance !== undefined &&
      distance >= range.min &&
      distance <= range.max;
    if (!manual && !modes.includes("single-shot")) return;
    const apply = async (focusMode: string, focusDistance?: number) => {
      try {
        const settings = {
          focusMode,
          ...(focusDistance !== undefined && { focusDistance }),
          ...(caps?.zoom &&
            current?.zoom !== undefined && { zoom: current.zoom }),
        };
        await track.applyConstraints({
          advanced: [settings as MediaTrackConstraintSet],
        });
        const actual = (track.getSettings?.() as CameraSettings | undefined)
          ?.focusMode;
        return !actual || actual === focusMode;
      } catch {
        return false;
      }
    };
    if (
      (manual && (await apply("manual", distance))) ||
      (modes.includes("single-shot") && (await apply("single-shot")))
    )
      return () => apply(previous);
  } catch {
    // Safari puede omitir estas capacidades o no permitir leerlas.
  }
}

type Device = Pick<MediaDeviceInfo, "label" | "deviceId" | "kind">;
export function lensType(label: string) {
  const name = label.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (/front|delantera|frontal|vorder|selfie|facetime/.test(name)) return;
  if (/triple|dreifach|dual|doble|doppel/.test(name)) return "virtual";
  if (
    /ultra[\s-]*(wide|gran[\s-]*angular|weitwinkel|grand[ -]?angle|grandangol)|0[.,]5\s*[x×]/.test(
      name,
    )
  )
    return "wide";
  if (
    /back|rear|trasera|ruck|hinten|environment/.test(name) &&
    !/tele|ultra|macro|depth|profundidad/.test(name)
  )
    return "main";
}

export function findLenses(devices: Device[]) {
  const cameras = devices.filter((d) => d.kind === "videoinput" && d.deviceId);
  const find = (type: string) =>
    cameras.find((d) => lensType(d.label) === type)?.deviceId;
  return { wide: find("wide"), virtual: find("virtual"), main: find("main") };
}

// No cambies una cámara desconocida por deducción. En iOS una cámara
// virtual puede pasar a macro sin cambiar el deviceId de la pista.
export function preferredLens(
  lenses: ReturnType<typeof findLenses>,
  current: ReturnType<typeof lensType>,
  zoom: number,
) {
  if (zoom === 0.5)
    return current === "wide" ? undefined : (lenses.wide ?? lenses.virtual);
  if (current === "virtual" || current === "wide") return lenses.main;
}

export const wideUnavailable =
  "Este navegador no da acceso a la cámara de 0,5x.";
