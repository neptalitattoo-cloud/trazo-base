type ZoomCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number };
};
type ZoomSettings = MediaTrackSettings & { zoom?: number };

function limits(track: MediaStreamTrack) {
  try {
    return (track.getCapabilities?.() as ZoomCapabilities | undefined)?.zoom;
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
      return (track.getSettings?.() as ZoomSettings | undefined)?.zoom;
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

type Device = Pick<MediaDeviceInfo, "label" | "deviceId" | "kind">;
export function lensType(label: string) {
  const name = label.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (/front|delantera|frontal|vorder|selfie|facetime/.test(name)) return;
  if (/triple|dreifach|dual[ -]?wide|doble gran angular/.test(name))
    return "virtual";
  if (
    /ultra[\s-]*(wide|gran[\s-]*angular|weitwinkel|grand[ -]?angle|grandangol)|0[.,]5\s*[x×]/.test(
      name,
    )
  )
    return "wide";
  if (
    /back|rear|trasera|ruck|hinten|environment/.test(name) &&
    !/tele|dual|doble|doppel/.test(name)
  )
    return "main";
}

export function findLenses(devices: Device[]) {
  const cameras = devices.filter((d) => d.kind === "videoinput" && d.deviceId);
  const find = (type: string) =>
    cameras.find((d) => lensType(d.label) === type)?.deviceId;
  return { wide: find("wide"), virtual: find("virtual"), main: find("main") };
}

export const wideUnavailable =
  "Este navegador no da acceso a la cámara de 0,5x.";
