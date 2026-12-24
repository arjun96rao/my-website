/**
 * Contextual line icons of the timeline: one per story beat, drawn for this site.
 *
 * Every icon is the inner markup of a 24 × 24 SVG that is stroked in `currentColor`
 * (1.5 wide, round caps and joins, no fill), so it takes the colour of whatever holds
 * it: the circular deep-dive button, the visual stage, the drawer header. A dot is a
 * zero-length line, which a round cap turns into a point.
 *
 * An icon sits on a button, so it must never be a glyph that already means an action
 * in everyday apps (a funnel filters, a microphone records, a phone calls, a sparkle
 * generates). Each one pictures something from its own story instead.
 *
 * `BeatIcon.astro` wraps the markup; nothing else should.
 */
export const TIMELINE_ICONS = {
  // AmbyTech
  /** A ship's wheel: taking the helm. */
  helm:
    '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.75"/><path d="M12 2.5v7.75M12 13.75v7.75M2.5 12h7.75M13.75 12h7.75M5.3 5.3l5.45 5.45M13.25 13.25l5.45 5.45M18.7 5.3l-5.45 5.45M10.75 13.25L5.3 18.7"/>',
  /** A thick manual under a scan line. */
  manual:
    '<path d="M6.5 4h10a1.5 1.5 0 0 1 1.5 1.5V20H8a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M6.5 18.5A1.5 1.5 0 0 1 8 17h10"/><path d="M3 10.5h18"/><path d="M10 7h4.5M10 13.75h4.5"/>',
  /** Two studded bricks, one built on the other: a platform to build on. */
  bricks:
    '<rect x="3" y="13.5" width="18" height="6.5" rx="1"/><rect x="9" y="7" width="12" height="6.5" rx="1"/><path d="M11 7V5.25h3V7M16 7V5.25h3V7M4.75 13.5v-1.75h3v1.75"/>',
  factory: '<path d="M3.5 20V10.5l5 3v-3l5 3V5h5.5v15z"/><path d="M3 20h18M8 16.5h1.5M13 16.5h1.5"/>',
  glasses:
    '<path d="M2.5 11.5h19"/><rect x="3.5" y="11.5" width="7" height="5.5" rx="2.2"/><rect x="13.5" y="11.5" width="7" height="5.5" rx="2.2"/><rect x="10.25" y="6.5" width="3.5" height="3" rx="0.8"/><path d="M12 9.5v2"/>',
  /** A sunrise: day one. */
  dawn:
    '<path d="M6.5 17a5.5 5.5 0 0 1 11 0"/><path d="M2.5 17h19M7 20.5h10"/><path d="M12 8V5.5M5.6 10.6L3.9 8.9M18.4 10.6l1.7-1.7"/>',

  // UC San Diego
  cap: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.6v4.1c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.1"/><path d="M21.5 9.5v5"/>',
  printer: '<path d="M8 3.5h8v4l-2.4 2.8h-3.2L8 7.5z"/><path d="M12 10.3v2.2"/><path d="M7 15h10M5.5 18h13M4 21h16"/>',
  window: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17M10 9v10.5M13.5 13h4M13.5 16h2.5"/>',
  /** A fire held in a viewfinder: spotting it from the air. */
  recon:
    '<path d="M3.5 7.5v-4h4M16.5 3.5h4v4M20.5 16.5v4h-4M7.5 20.5h-4v-4"/><path d="M12.2 6c.55 2.7 3.5 4.2 3.5 7.85a3.7 3.7 0 0 1-7.4 0c0-1.35.55-2.4 1.3-3.15.25 1.2.85 1.85 1.65 2.15-.35-2.4-.1-4.6.95-6.85z"/>',
  morph: '<circle cx="5.5" cy="12" r="2.75"/><rect x="9.75" y="9.25" width="5.5" height="5.5" rx="1.2"/><path d="M19.25 9l2.75 5.5h-5.5z"/>',
  /** Three beacons fixing one point in space. */
  triangulate:
    '<circle cx="12" cy="4.5" r="2"/><circle cx="4.5" cy="18.5" r="2"/><circle cx="19.5" cy="18.5" r="2"/><path d="M12 6.5v3.75M6.1 17.3l3.4-2.1M17.9 17.3l-3.4-2.1"/><path d="M12 13.5v.01" stroke-width="3.25"/>',

  // COVID transition
  diamonds: '<path d="M2.5 12l5-5 5 5-5 5z"/><path d="M11.5 12l5-5 5 5-5 5z"/>',
  paw:
    '<circle cx="6.5" cy="10.5" r="1.6"/><circle cx="10" cy="6.75" r="1.6"/><circle cx="14" cy="6.75" r="1.6"/><circle cx="17.5" cy="10.5" r="1.6"/><path d="M12 11.5c-2.6 0-4.6 2.3-4.6 4.4 0 1.5 1.1 2.4 2.4 2.4.9 0 1.4-.5 2.2-.5s1.3.5 2.2.5c1.3 0 2.4-.9 2.4-2.4 0-2.1-2-4.4-4.6-4.4z"/>',

  // Cerner
  /** Three map tasks folding into one result. */
  reduce:
    '<rect x="3" y="3.5" width="4.5" height="4.5" rx="1"/><rect x="3" y="9.75" width="4.5" height="4.5" rx="1"/><rect x="3" y="16" width="4.5" height="4.5" rx="1"/><circle cx="18" cy="12" r="3"/><path d="M7.5 5.75c4.5 0 4 6.25 7.5 6.25M7.5 12H15M7.5 18.25c4.5 0 4-6.25 7.5-6.25"/>',
  /** A warning beacon: a live incident. */
  siren:
    '<path d="M7 16.5V13a5 5 0 0 1 10 0v3.5"/><path d="M5 16.5h14V20H5z"/><path d="M12 13v3.5"/><path d="M12 5V3M5.75 7.25L4.5 6M18.25 7.25L19.5 6"/>',
  /** A speaker behind a lectern. */
  lectern:
    '<circle cx="12" cy="5" r="2.25"/><path d="M8 11a4 4 0 0 1 8 0"/><path d="M5 11h14v3.25H5z"/><path d="M7.5 14.25v6.25h9v-6.25"/>',
  /** A stethoscope. */
  stethoscope:
    '<path d="M5.5 3.5H4.75v5a4.25 4.25 0 0 0 8.5 0v-5H12.5"/><path d="M9 12.75V15a4.5 4.5 0 0 0 9 0v-1.75"/><circle cx="18" cy="11.25" r="2"/>',

  // MIT Manipal
  /** A sprout: curiosity finding room. */
  sprout:
    '<path d="M12 20.5V11"/><path d="M12 14c-4.25 0-6.5-2.25-6.5-6 4.25 0 6.5 2.25 6.5 6z"/><path d="M12 11c0-3.5 2-5.5 6-5.5 0 3.5-2 5.5-6 5.5z"/><path d="M7.5 20.5h9"/>',
  /** A VR headset. */
  visor:
    '<path d="M3 10.5A2.5 2.5 0 0 1 5.5 8h13a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-2.5 2.5h-2.9l-1.85-2.5h-3.5L8.4 17H5.5A2.5 2.5 0 0 1 3 14.5z"/><circle cx="8" cy="12" r="1.4"/><circle cx="16" cy="12" r="1.4"/>',
  /** Fest bunting. */
  bunting:
    '<path d="M2.5 5.5c6 3.6 13 3.6 19 0"/><path d="M4.75 6.75l1.5 6 3.4-4.6M10.15 8.2L12 14.5l1.85-6.3M14.35 8.15l3.4 4.6 1.5-6"/><path d="M6.5 18.5v.01M12 20v.01M17.5 18.5v.01"/>',
  card: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M12 8l3 4-3 4-3-4z"/>',

  // Origins
  pan: '<path d="M3 12h14v1.5a4.5 4.5 0 0 1-4.5 4.5h-5A4.5 4.5 0 0 1 3 13.5z"/><path d="M17 13.25h4.5"/><path d="M7.5 8.5c0-1.5 1.5-1.5 1.5-3M12 8.5c0-1.5 1.5-1.5 1.5-3"/>',
  handheld:
    '<rect x="5" y="2.5" width="14" height="19" rx="2.2"/><rect x="8" y="5.5" width="8" height="6" rx="0.9"/><path d="M8.75 16h3M10.25 14.5v3"/><path d="M15.25 16v.01"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18"/><path d="M5.7 5.6a9 9 0 0 1 0 12.8M18.3 5.6a9 9 0 0 0 0 12.8"/>',
  top: '<path d="M12 3v3"/><ellipse cx="12" cy="9" rx="8" ry="3"/><path d="M5.2 10.8l5.3 6.7h3l5.3-6.7"/><path d="M12 17.5V21"/>',
  /** Two trading cards, the front one carrying an energy mark. */
  deck:
    '<path d="M9.5 6V4.7a1.2 1.2 0 0 1 1.2-1.2h7.6a1.2 1.2 0 0 1 1.2 1.2v10.6a1.2 1.2 0 0 1-1.2 1.2H16"/><rect x="4.5" y="6" width="11.5" height="14.5" rx="1.2"/><path d="M11.25 9.25l-3 4.5h4l-3 4.5"/>',
  joint: '<circle cx="12" cy="11.5" r="3"/><path d="M6.4 13.5a6 6 0 0 0 11.2 0"/><path d="M12 3v5.5M8.9 18.6L7.5 21.5M15.1 18.6l1.4 2.9"/>',

  // Closing beat
  /** A question mark inside the logo's hexagon. */
  why: '<path d="M12 2.75l8 4.625v9.25l-8 4.625-8-4.625v-9.25z"/><path d="M9.4 9.6a2.6 2.6 0 1 1 3.9 2.25c-.8.5-1.3 1.05-1.3 2"/><path d="M12 16.75v.01"/>',
} as const;

export type IconId = keyof typeof TIMELINE_ICONS;

/**
 * Signal glyphs, 12 × 12, drawn like the icons above. A stud for a skill (a building
 * block), the logo's hexagon for a trait (who is doing the building), an opening
 * quotation mark for a lesson.
 */
export const SIGNAL_GLYPHS = {
  skill: '<rect x="2" y="2" width="8" height="8" rx="1.6" fill="currentColor" stroke="none"/>',
  trait: '<path d="M6 1.25l4.1 2.375v4.75L6 10.75 1.9 8.375v-4.75z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  lesson:
    '<path d="M1.5 9.25V6.5c0-2.1 1.1-3.6 3.25-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M6.75 9.25V6.5c0-2.1 1.1-3.6 3.25-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
} as const;
