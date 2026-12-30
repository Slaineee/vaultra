/** Motion uses seconds, CSS custom properties are published by the appearance hook. */
export const duration = {
  press: 0.09,
  hover: 0.14,
  tooltip: 0.15,
  menu: 0.22,
  lens: 0.32,
  view: 0.2,
  navigation: 0.22,
  sidebar: 0.24,
  dialog: 0.22,
  dismiss: 0.16,
  detail: 0.28,
  close: 0.2,
  shared: 0.34,
  ambient: 0.48,
  progress: 0.22,
} as const;

export const ease = [0.16, 1, 0.3, 1] as const;
export const spring = { type: "spring", stiffness: 400, damping: 32, mass: 0.8 } as const;
export const fade = { duration: duration.view, ease };
export const slide = { duration: duration.sidebar, ease };

export function installMotionTokens() {
  const { style } = document.documentElement;
  for (const [name, seconds] of Object.entries(duration)) {
    style.setProperty("--time-" + name, seconds + "s");
  }
  style.setProperty("--ease-out", "cubic-bezier(" + ease.join(",") + ")");
}
