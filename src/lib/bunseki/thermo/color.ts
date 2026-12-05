const COLD_RGB = { r: 0x1e, g: 0x3a, b: 0x6e } as const; // #1e3a6e (紺)
const HOT_RGB = { r: 0xc9, g: 0xa5, b: 0x4a } as const; // #c9a54a (金)

function toHexByte(n: number): string {
  const clamped = Math.max(0, Math.min(255, Math.round(n)));
  return clamped.toString(16).padStart(2, "0");
}

/**
 * 温度計の液面の高さ level（0〜1）に対応する色を、
 * 紺 #1e3a6e から金 #c9a54a への RGB 線形補間で #rrggbb として返す。
 */
export function thermoColor(level: number): string {
  const t = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0.5;
  const r = COLD_RGB.r + (HOT_RGB.r - COLD_RGB.r) * t;
  const g = COLD_RGB.g + (HOT_RGB.g - COLD_RGB.g) * t;
  const b = COLD_RGB.b + (HOT_RGB.b - COLD_RGB.b) * t;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}
