/**
 * Contextual line icons of the timeline: one per story beat, drawn for this site.
 *
 * Every icon is the inner markup of a 24 × 24 SVG that is stroked in `currentColor`
 * (1.5 wide, round caps and joins, no fill), so it takes the colour of whatever holds
 * it: the circular deep-dive button, the visual stage, the drawer header. A dot is a
 * zero-length line, which a round cap turns into a point.
 *
 * `BeatIcon.astro` wraps the markup; nothing else should.
 */
export const TIMELINE_ICONS = {
  // AmbyTech
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/>',
  layers: '<path d="M12 3.5l8.5 4.25L12 12 3.5 7.75z"/><path d="M3.5 12L12 16.25 20.5 12"/><path d="M3.5 16.25L12 20.5l8.5-4.25"/>',
  sliders:
    '<path d="M4 7h8.5M16.5 7H20M4 12h2.5M10.5 12H20M4 17h10.5M18.5 17H20"/><circle cx="14.5" cy="7" r="2"/><circle cx="8.5" cy="12" r="2"/><circle cx="16.5" cy="17" r="2"/>',
  factory: '<path d="M3.5 20V10.5l5 3v-3l5 3V5h5.5v15z"/><path d="M3 20h18M8 16.5h1.5M13 16.5h1.5"/>',
  glasses:
    '<path d="M2.5 11.5h19"/><rect x="3.5" y="11.5" width="7" height="5.5" rx="2.2"/><rect x="13.5" y="11.5" width="7" height="5.5" rx="2.2"/><rect x="10.25" y="6.5" width="3.5" height="3" rx="0.8"/><path d="M12 9.5v2"/>',
  spark:
    '<path d="M11 3.5c.6 4.4 2.6 6.4 7 7-4.4.6-6.4 2.6-7 7-.6-4.4-2.6-6.4-7-7 4.4-.6 6.4-2.6 7-7z"/><path d="M18.5 16v4M16.5 18h4"/>',

  // UC San Diego
  cap: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.6v4.1c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.1"/><path d="M21.5 9.5v5"/>',
  printer: '<path d="M8 3.5h8v4l-2.4 2.8h-3.2L8 7.5z"/><path d="M12 10.3v2.2"/><path d="M7 15h10M5.5 18h13M4 21h16"/>',
  window: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17M10 9v10.5M13.5 13h4M13.5 16h2.5"/>',
  flame:
    '<path d="M12.2 3.5c.6 3 3.8 4.6 3.8 8.6a4 4 0 0 1-8 0c0-1.5.6-2.6 1.4-3.4.3 1.3.9 2 1.8 2.3-.4-2.6-.1-5 1-7.5z"/><path d="M5 20.5h14"/>',
  morph: '<circle cx="5.5" cy="12" r="2.75"/><rect x="9.75" y="9.25" width="5.5" height="5.5" rx="1.2"/><path d="M19.25 9l2.75 5.5h-5.5z"/>',
  wifi: '<path d="M3.5 9.5a12 12 0 0 1 17 0"/><path d="M6.6 12.9a7.6 7.6 0 0 1 10.8 0"/><path d="M9.6 16.1a3.4 3.4 0 0 1 4.8 0"/><path d="M12 19.25v.01"/>',

  // COVID transition
  diamonds: '<path d="M2.5 12l5-5 5 5-5 5z"/><path d="M11.5 12l5-5 5 5-5 5z"/>',
  paw:
    '<circle cx="6.5" cy="10.5" r="1.6"/><circle cx="10" cy="6.75" r="1.6"/><circle cx="14" cy="6.75" r="1.6"/><circle cx="17.5" cy="10.5" r="1.6"/><path d="M12 11.5c-2.6 0-4.6 2.3-4.6 4.4 0 1.5 1.1 2.4 2.4 2.4.9 0 1.4-.5 2.2-.5s1.3.5 2.2.5c1.3 0 2.4-.9 2.4-2.4 0-2.1-2-4.4-4.6-4.4z"/>',

  // Cerner
  funnel: '<path d="M3.5 5h17l-6.75 7.75v6.5l-3.5-2v-4.5z"/>',
  pulse: '<path d="M2.5 12.5h4l2.25-6.5 4 12.5L15.5 12.5h6"/>',
  mic: '<rect x="9" y="3" width="6" height="10.5" rx="3"/><path d="M5.75 11.25a6.25 6.25 0 0 0 12.5 0"/><path d="M12 17.5V21M9 21h6"/>',
  cross: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',

  // MIT Manipal
  toggle: '<rect x="3" y="7.5" width="18" height="9" rx="4.5"/><circle cx="16.5" cy="12" r="2.5"/><path d="M6.5 12h3"/>',
  hand:
    '<path d="M8 12.5V6.25a1.25 1.25 0 0 1 2.5 0v5.25"/><path d="M10.5 11V4.75a1.25 1.25 0 0 1 2.5 0V11"/><path d="M13 11V6.25a1.25 1.25 0 0 1 2.5 0V12"/><path d="M15.5 12V8.75a1.25 1.25 0 0 1 2.5 0V15a6 6 0 0 1-6 6h-.75a6 6 0 0 1-4.6-2.15L4 15.6a1.3 1.3 0 0 1 2-1.65l2 2.05"/>',
  phone:
    '<path d="M6.6 3.5h2.9l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v2.9a2 2 0 0 1-2.2 2A16.6 16.6 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/>',
  card: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M12 8l3 4-3 4-3-4z"/>',

  // Origins
  pan: '<path d="M3 12h14v1.5a4.5 4.5 0 0 1-4.5 4.5h-5A4.5 4.5 0 0 1 3 13.5z"/><path d="M17 13.25h4.5"/><path d="M7.5 8.5c0-1.5 1.5-1.5 1.5-3M12 8.5c0-1.5 1.5-1.5 1.5-3"/>',
  handheld:
    '<rect x="5" y="2.5" width="14" height="19" rx="2.2"/><rect x="8" y="5.5" width="8" height="6" rx="0.9"/><path d="M8.75 16h3M10.25 14.5v3"/><path d="M15.25 16v.01"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18"/><path d="M5.7 5.6a9 9 0 0 1 0 12.8M18.3 5.6a9 9 0 0 0 0 12.8"/>',
  top: '<path d="M12 3v3"/><ellipse cx="12" cy="9" rx="8" ry="3"/><path d="M5.2 10.8l5.3 6.7h3l5.3-6.7"/><path d="M12 17.5V21"/>',
  cycle:
    '<circle cx="12" cy="5.5" r="2.25"/><circle cx="5.5" cy="17.5" r="2.25"/><circle cx="18.5" cy="17.5" r="2.25"/><path d="M10.8 7.5L6.7 15.5M13.2 7.5l4.1 8M7.75 17.5h8.5"/>',
  joint: '<circle cx="12" cy="11.5" r="3"/><path d="M6.4 13.5a6 6 0 0 0 11.2 0"/><path d="M12 3v5.5M8.9 18.6L7.5 21.5M15.1 18.6l1.4 2.9"/>',

  // Closing beat
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.25 9.5a2.75 2.75 0 1 1 4.1 2.4c-.85.5-1.35 1.1-1.35 2.1"/><path d="M12 17v.01"/>',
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
