// The chapters behind /explore/bricks/, oldest first, and the brick that stands for each.
// Sizes are in studs (x, z) and plates (y); a standard brick is three plates tall.
export interface Brick {
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  h: number;
  color: string;
  printed?: boolean;
}

export interface Chapter {
  id: string;
  name: string;
  when: string;
  note: string;
  story?: string;
  brick: Brick;
}

export const chapters: Chapter[] = [
  {
    id: 'origins',
    name: 'Origins and making',
    when: '2004-2014',
    note: 'I inherited my older brother’s mixed LEGO bucket, then added Bionicle and Technic. I never followed the manuals.',
    brick: { x: -4, z: -3, y: 0, w: 8, d: 6, h: 3, color: '#c0281f' },
  },
  {
    id: 'manipal',
    name: 'Computer science, Manipal',
    when: '2014-2018',
    note: 'I studied computer science at Manipal Institute of Technology, drawn to networks and cryptography. My capstone was a sensor glove for working in 3D space in VR.',
    brick: { x: -3, z: -2, y: 3, w: 4, d: 7, h: 3, color: '#eeebe4' },
  },
  {
    id: 'cerner',
    name: 'Cerner',
    when: '2018-2021',
    note: 'As a software engineer in Population Health, I moved one filter and cut a shared Hadoop job’s cluster load by 90%. I also spoke at Cerner’s DevCon twice, starting in my first year.',
    story: '/stories/hadoop/',
    brick: { x: -2, z: -2, y: 6, w: 8, d: 2, h: 3, color: '#33363b' },
  },
  {
    id: 'design-thinking',
    name: 'Design thinking',
    when: '2021',
    note: 'I spent nine months on a design thinking diploma. It ended in a redesigned walking assistant for older people and people recovering from injuries.',
    brick: { x: -3, z: -3, y: 9, w: 4, d: 6, h: 1, color: '#e6ad2b' },
  },
  {
    id: 'rady',
    name: 'UC San Diego, Rady',
    when: '2022-2024',
    note: 'During my MBA I co-founded Sitewise with a PhD researcher. We tested 3D Wi-Fi sensing in three markets, then made an honest stop.',
    story: '/stories/sitewise/',
    brick: { x: -6, z: -1, y: 10, w: 8, d: 2, h: 3, color: '#2d5f8f' },
  },
  {
    id: 'printing',
    name: '3D printing',
    when: '2023-2025',
    note: 'I started in the UCSD Design Lab, then bought my own printer to explore print-in-place joints.',
    brick: { x: -2, z: -2, y: 13, w: 4, d: 3, h: 3, color: '#c9c7c1', printed: true },
  },
  {
    id: 'platform',
    name: 'AmbyTech, AI platform',
    when: '2024-Present',
    note: 'I am the sole product manager. Our agentic platform turns messy factory manuals and videos into verified procedures.',
    story: '/stories/agentic-platform/',
    brick: { x: -2, z: -2, y: 16, w: 2, d: 2, h: 6, color: '#eeebe4' },
  },
  {
    id: 'ambykit',
    name: 'AmbyTech, AmbyKit',
    when: '2024-Present',
    note: 'We took our hands-free support kit from $3,000+ AR glasses to a one-tap call on an iPad.',
    story: '/stories/support-kit/',
    brick: { x: 0, z: -3, y: 16, w: 2, d: 6, h: 1, color: '#c0281f' },
  },
];
