export interface BrickChapter {
  title: string;
  years: string;
  note: string;
  storyHref?: string;
  storyLabel?: string;
  w: number;
  d: number;
  gx: number;
  gy: number;
  gz: number;
  color: string;
  extract: [number, number, number];
  tilt: [number, number];
}

export const BRICK_UNIT = {
  pitch: 8.0,
  height: 9.6,
  studRadius: 2.4,
  studHeight: 1.7,
  clearance: 0.22,
  bevel: 0.32,
} as const;

export const BRICK_CHAPTERS: BrickChapter[] = [
  {
    title: 'Origins and making',
    years: '2004-2014',
    note: "I inherited my older brother's mixed LEGO bucket, added Bionicle and Technic, and never followed the manuals.",
    w: 4, d: 4, gx: 0, gy: 0, gz: 0,
    color: '#DED6C9',
    extract: [0, 0.8, 9.5],
    tilt: [0.02, 0],
  },
  {
    title: 'Manipal, computer science',
    years: '2014-2018',
    note: 'I studied computer science at Manipal Institute of Technology, drawn to networks and cryptography. My capstone was a sensor glove for working in 3D space in VR.',
    w: 3, d: 3, gx: 0, gy: 1, gz: 0,
    color: '#466582',
    extract: [-10.5, 2.6, 2.0],
    tilt: [0.015, 0.032],
  },
  {
    title: 'Cerner',
    years: '2018-2021',
    note: "As a Population Health software engineer, I moved one filter and cut a shared Hadoop job's cluster load by 90%. I spoke at Cerner's DevCon twice, starting in my first year.",
    storyHref: '/stories/hadoop/',
    storyLabel: 'Read the Cerner story',
    w: 3, d: 2, gx: 1, gy: 2, gz: 0,
    color: '#5A8174',
    extract: [10.5, 2.6, -3.5],
    tilt: [-0.02, -0.032],
  },
  {
    title: 'Design thinking',
    years: '2021',
    note: 'I did a nine-month design thinking diploma, ending in a redesigned walking assistant for older people and people recovering from injuries.',
    w: 3, d: 2, gx: 1, gy: 3, gz: 1,
    color: '#D4A148',
    extract: [8.0, 2.6, 8.5],
    tilt: [0.022, -0.028],
  },
  {
    title: 'UC San Diego, Rady',
    years: '2022-2024',
    note: 'During my MBA, I co-founded Sitewise with a PhD researcher and tested 3D Wi-Fi sensing in three markets before an honest stop.',
    storyHref: '/stories/sitewise/',
    storyLabel: 'Read the Sitewise story',
    w: 2, d: 2, gx: 2, gy: 4, gz: 1,
    color: '#2A425B',
    extract: [10.5, 2.6, 4.5],
    tilt: [0.02, -0.032],
  },
  {
    title: '3D printing',
    years: '2023-2025',
    note: 'I started in the UCSD Design Lab, then bought my own printer to explore print-in-place joints.',
    w: 2, d: 2, gx: 0, gy: 4, gz: 1,
    color: '#96928B',
    extract: [-10.5, 2.6, 4.5],
    tilt: [0.02, 0.032],
  },
  {
    title: 'AmbyTech, AI platform',
    years: '2024-Present',
    note: 'As sole product manager, I build an agentic platform that turns messy factory manuals and videos into verified procedures.',
    storyHref: '/stories/agentic-platform/',
    storyLabel: 'Read the AI platform story',
    w: 3, d: 2, gx: 1, gy: 5, gz: 0,
    color: '#34383F',
    extract: [9.5, 2.6, -5.0],
    tilt: [-0.02, -0.032],
  },
  {
    title: 'AmbyTech, AmbyKit',
    years: '2024-Present',
    note: 'I took our hands-free support kit from $3,000+ AR glasses to a one-tap call on an iPad.',
    storyHref: '/stories/support-kit/',
    storyLabel: 'Read the AmbyKit story',
    w: 2, d: 2, gx: 1, gy: 6, gz: 1,
    color: '#C2513A',
    extract: [0, 6.4, 2.5],
    tilt: [0.035, -0.02],
  },
];
