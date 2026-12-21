/**
 * Bespoke minimal line-art SVG icons (20×20 grid, 1.5px stroke) for every beat's
 * contextual circular deep-dive trigger (`R2 A3` + `R2 C3`).
 */
import type { BeatIconId } from "../../data/timeline-beats";

const ICON_PATHS: Record<BeatIconId, string> = {
  compass:
    `<circle cx="10" cy="10" r="7.25"/>` +
    `<polygon points="13.2,6.8 11.2,11.2 6.8,13.2 8.8,8.8"/>`,
  layers:
    `<path d="M10 3.2 17 6.8 10 10.4 3 6.8Z"/>` +
    `<path d="M3 10.2 10 13.8 17 10.2"/>` +
    `<path d="M3 13.4 10 17 17 13.4"/>`,
  sliders:
    `<path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13"/>` +
    `<circle cx="7.5" cy="5.5" r="1.7" fill="var(--navy)"/>` +
    `<circle cx="13" cy="10" r="1.7" fill="var(--navy)"/>` +
    `<circle cx="8.5" cy="14.5" r="1.7" fill="var(--navy)"/>`,
  glasses:
    `<path d="M3 9.5h14"/>` +
    `<rect x="3.5" y="9.5" width="5.2" height="4.2" rx="1.6"/>` +
    `<rect x="11.3" y="9.5" width="5.2" height="4.2" rx="1.6"/>` +
    `<rect x="7.8" y="5.8" width="4.4" height="2.4" rx="0.9"/>`,
  spark:
    `<path d="M10 2.6 11.7 8.3 17.4 10 11.7 11.7 10 17.4 8.3 11.7 2.6 10 8.3 8.3Z"/>`,
  graduation:
    `<path d="M2.5 8.5 10 4.8 17.5 8.5 10 12.2Z"/>` +
    `<path d="M5.5 10.3v3.8c0 1.2 2 2.2 4.5 2.2s4.5-1 4.5-2.2v-3.8"/>` +
    `<path d="M16.5 9.2v4.3"/>`,
  "grid-morph":
    `<rect x="3.2" y="3.2" width="5.6" height="5.6" rx="1.2"/>` +
    `<rect x="11.2" y="3.2" width="5.6" height="9.2" rx="1.2"/>` +
    `<rect x="3.2" y="11.2" width="5.6" height="5.6" rx="1.2"/>` +
    `<path d="M11.2 15.2h5.6"/>`,
  printer:
    `<path d="M4.5 4h11M7.2 4v3.2l2.8 2.3 2.8-2.3V4"/>` +
    `<path d="M10 9.5v2.2"/>` +
    `<path d="M4.5 16h11M6.2 13.8h7.6"/>`,
  radar:
    `<circle cx="10" cy="10" r="7.2"/>` +
    `<circle cx="10" cy="10" r="3.8" stroke-dasharray="2.2 2"/>` +
    `<path d="M10 10 15.1 5.3"/>` +
    `<circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none"/>`,
  wireframe:
    `<rect x="3" y="4" width="14" height="12" rx="1.8"/>` +
    `<path d="M3 7.8h14M8.2 7.8V16"/>`,
  mesh:
    `<circle cx="4.5" cy="14" r="1.7"/>` +
    `<circle cx="10" cy="5.2" r="1.7"/>` +
    `<circle cx="15.5" cy="13.5" r="1.7"/>` +
    `<path d="M5.6 12.5 9.1 6.7M10.9 6.7 14.5 12M6.2 14l7.6-.4"/>`,
  helix:
    `<path d="M6 3.2c0 3.4 8 3.4 8 6.8s-8 3.4-8 6.8"/>` +
    `<path d="M14 3.2c0 3.4-8 3.4-8 6.8s8 3.4 8 6.8"/>` +
    `<path d="M7.2 6.6h5.6M7.2 13.4h5.6"/>`,
  iterate:
    `<path d="M15.6 7.5A6.2 6.2 0 0 0 4.8 6.6"/>` +
    `<path d="M15.8 4.4v3.3h-3.3"/>` +
    `<path d="M4.4 12.5a6.2 6.2 0 0 0 10.8.9"/>` +
    `<path d="M4.2 15.6v-3.3h3.3"/>`,
  pipeline:
    `<path d="M2.8 6.2h4.4l2.4 2.3h2.8l2.4-2.3h2.4"/>` +
    `<path d="M2.8 13.8h4.4l2.4-2.3h2.8l2.4 2.3h2.4"/>` +
    `<path d="M9.6 10h4.2M12.2 8.4 13.9 10l-1.7 1.6"/>`,
  terminal:
    `<rect x="3" y="4.2" width="14" height="11.6" rx="1.8"/>` +
    `<path d="M6.2 8.4 8.8 10.4 6.2 12.4M10.6 12.4h3.2"/>`,
  mic:
    `<rect x="7.6" y="3.2" width="4.8" height="8" rx="2.4"/>` +
    `<path d="M5.2 9.8a4.8 4.8 0 0 0 9.6 0M10 14.6v2.6M7.5 17.2h5"/>`,
  pulse:
    `<path d="M2.6 10.4h3.2l1.8-4.8 2.8 8.6 2-3.8h5"/>`,
  glove:
    `<path d="M6.5 11.2V6.2a1 1 0 0 1 2 0v3.2M8.5 9.2V4.8a1 1 0 0 1 2 0v4.4M10.5 9.2V5.4a1 1 0 0 1 2 0v4.2M12.5 9.6V7a1 1 0 0 1 2 0v5.2a4.6 4.6 0 0 1-4.6 4.6H9.6a3.8 3.8 0 0 1-3.1-1.6l-1.7-2.4a1 1 0 0 1 1.6-1.2Z"/>`,
  handshake:
    `<path d="M3.2 10.4 6.4 7.2c.8-.8 2-.8 2.8 0l1.6 1.6"/>` +
    `<path d="M16.8 10.4 13.6 7.2c-.8-.8-2-.8-2.8 0L8.4 9.6c-.7.7-.7 1.7 0 2.4.7.7 1.7.7 2.4 0l1.2-1.2 2.4 2.4"/>` +
    `<path d="M5.2 12.4 8.2 15.4"/>`,
  cards:
    `<rect x="4" y="4.8" width="7.4" height="10.4" rx="1.4" transform="rotate(-8 7.7 10)"/>` +
    `<rect x="8.8" y="4.8" width="7.4" height="10.4" rx="1.4" transform="rotate(8 12.5 10)" fill="var(--navy)"/>` +
    `<path d="M12.5 8.2 14 10l-1.5 1.8L11 10Z"/>`,
  flame:
    `<path d="M10.4 2.8c.5 3.1-2.6 4.4-2.6 7.4a3.2 3.2 0 0 0 6.4 0c0-1.6-.7-3-1.6-4.2 1.8 1.2 3.2 3.3 3.2 5.7A5.8 5.8 0 0 1 4.2 11.7c0-3.4 2.8-5.7 6.2-8.9Z"/>`,
  gamepad:
    `<rect x="3" y="6.2" width="14" height="8" rx="3.4"/>` +
    `<path d="M6.8 8.6v3.2M5.2 10.2h3.2"/>` +
    `<circle cx="12.6" cy="9.4" r="0.7" fill="currentColor" stroke="none"/>` +
    `<circle cx="14.4" cy="11" r="0.7" fill="currentColor" stroke="none"/>`,
  court:
    `<circle cx="10" cy="10" r="6.8"/>` +
    `<path d="M3.2 10h13.6M10 3.2v13.6"/>` +
    `<path d="M5.2 5.2c2.2 2.2 2.2 7.4 0 9.6M14.8 5.2c-2.2 2.2-2.2 7.4 0 9.6"/>`,
  spin:
    `<circle cx="10" cy="10" r="6.8"/>` +
    `<circle cx="10" cy="10" r="3.4"/>` +
    `<path d="M10 3.2 12.2 6.8M16.8 10 13.2 12.2M10 16.8 7.8 13.2M3.2 10 6.8 7.8"/>`,
  diamond:
    `<polygon points="10,3 17,10 10,17 3,10"/>` +
    `<polygon points="10,6.6 13.4,10 10,13.4 6.6,10"/>`,
  joint:
    `<circle cx="6.2" cy="13.8" r="2.2"/>` +
    `<circle cx="13.8" cy="6.2" r="2.2"/>` +
    `<path d="M7.8 12.2 12.2 7.8M4 13.8H2.4M17.6 6.2H16M6.2 16v1.6M13.8 2.4V4"/>`,
};

export function renderBeatIconSvg(icon: BeatIconId, size = 18): string {
  const body = ICON_PATHS[icon] ?? ICON_PATHS.spark;
  return (
    `<svg viewBox="0 0 20 20" width="${size}" height="${size}" fill="none" ` +
    `stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ` +
    `aria-hidden="true">${body}</svg>`
  );
}
