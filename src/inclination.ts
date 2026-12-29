// En vertical, beta mide el ángulo con la horizontal. En horizontal el
// eje vertical de la pantalla corresponde al eje lateral del dispositivo.
export function phoneTilt(beta: number, gamma: number | null, angle: number) {
  const rotation = (angle + 360) % 360;
  const tilt =
    rotation === 90
      ? -(gamma ?? 0)
      : rotation === 270
        ? (gamma ?? 0)
        : rotation === 180
          ? -beta
          : beta;
  return Math.round(Math.max(-45, Math.min(45, tilt)));
}

export async function readInclination(signal: AbortSignal) {
  const sensor =
    window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<string>;
    };
  if (
    !sensor ||
    (sensor.requestPermission &&
      (await sensor.requestPermission()) !== "granted") ||
    signal.aborted
  )
    return null;

  return new Promise<number | null>((resolve) => {
    function finish(value: number | null) {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      window.removeEventListener("deviceorientation", sample);
      resolve(value);
    }
    const cancel = () => finish(null);
    const timer = window.setTimeout(cancel, 2500);
    function sample({ beta, gamma }: DeviceOrientationEvent) {
      const angle = screen.orientation?.angle ?? window.orientation ?? 0;
      if (
        beta === null ||
        !Number.isFinite(beta) ||
        (angle % 180 && !Number.isFinite(gamma))
      )
        return;
      finish(phoneTilt(beta, gamma, angle));
    }
    signal.addEventListener("abort", cancel);
    window.addEventListener("deviceorientation", sample);
  });
}
