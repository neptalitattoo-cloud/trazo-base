import type { Page } from "@playwright/test";

type TouchPoint = { x: number; y: number; id?: number };

export async function touchGesture(
  page: Page,
  start: TouchPoint[],
  end: TouchPoint[],
) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: start,
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: end,
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
}

export function pinch(
  page: Page,
  x: number,
  y: number,
  from: number,
  to: number,
) {
  const fingers = (d: number) => [
    { x: x - d, y, id: 1 },
    { x: x + d, y, id: 2 },
  ];
  return touchGesture(page, fingers(from), fingers(to));
}
