import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  ShadowMaterial,
  SphereGeometry,
  Texture,
  TorusGeometry,
} from 'three';
import { ARC_R, BALL_R, BOARD, NECK, RIM, SLAB } from './constants';

const WIDTH = SLAB.x * 2;
const DEPTH = SLAB.z1 - SLAB.z0;

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Small repeatable random numbers, so the floor is the same floor every visit. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Maple planks, a stained key, and painted lines, all in one texture. */
function floorTexture(size: number): Texture {
  const px = size / WIDTH;
  return paint(size, Math.round(DEPTH * px), (c) => {
    const rand = seeded(11);
    const H = c.canvas.height;
    const plank = 0.115 * px;
    for (let x = 0; x < size; x += plank) {
      let y = -rand() * 2 * px;
      while (y < H) {
        const long = (1 + rand() * 1.8) * px;
        const light = 68 + rand() * 7;
        c.fillStyle = `hsl(${31 + rand() * 4} ${50 + rand() * 10}% ${light}%)`;
        c.fillRect(x, y, plank + 1, long + 1);
        // Grain.
        c.strokeStyle = `hsla(27, 45%, 45%, ${0.05 + rand() * 0.07})`;
        c.lineWidth = 1;
        for (let g = 0; g < 3; g++) {
          const gx = x + rand() * plank;
          c.beginPath();
          c.moveTo(gx, y);
          c.bezierCurveTo(gx + rand() * 3, y + long * 0.3, gx - rand() * 3, y + long * 0.7, gx, y + long);
          c.stroke();
        }
        c.fillStyle = 'hsla(26, 40%, 30%, 0.2)';
        c.fillRect(x, y, plank, 1);
        y += long;
      }
      c.fillStyle = 'hsla(26, 40%, 30%, 0.16)';
      c.fillRect(x, 0, 1, H);
    }

    // From here on, work in court metres.
    c.setTransform(px, 0, 0, px, size / 2, -SLAB.z0 * px);
    const key = 1.83;
    const top = 5.79;
    c.fillStyle = 'rgba(186, 98, 54, 0.3)';
    c.fillRect(-key, 0, key * 2, top);

    c.strokeStyle = 'rgba(255, 252, 246, 0.95)';
    c.lineWidth = 0.065;
    const stroke = (draw: () => void) => {
      c.beginPath();
      draw();
      c.stroke();
    };
    stroke(() => c.rect(0.35 - SLAB.x, 0, (SLAB.x - 0.35) * 2, SLAB.z1 + 1));
    stroke(() => c.rect(-key, 0, key * 2, top));
    stroke(() => c.arc(0, top, key, 0, Math.PI));
    c.setLineDash([0.32, 0.26]);
    stroke(() => c.arc(0, top, key, Math.PI, Math.PI * 2));
    c.setLineDash([]);
    stroke(() => {
      c.moveTo(-ARC_R, 0);
      c.lineTo(-ARC_R, RIM.z);
      c.arc(0, RIM.z, ARC_R, Math.PI, 0, true);
      c.lineTo(ARC_R, 0);
    });
    stroke(() => c.arc(0, RIM.z, 1.22, Math.PI, 0, true));
    for (const z of [2.15, 3.1, 4.0, 4.9]) {
      stroke(() => {
        c.moveTo(-key - 0.2, z);
        c.lineTo(-key, z);
        c.moveTo(key, z);
        c.lineTo(key + 0.2, z);
      });
    }
  });
}

function boardTexture(): Texture {
  const px = 280;
  const w = BOARD.halfW * 2;
  const h = BOARD.y1 - BOARD.y0;
  return paint(w * px, h * px, (c) => {
    c.scale(px, px);
    c.fillStyle = 'rgba(214, 229, 236, 0.34)';
    c.fillRect(0, 0, w, h);
    // One diagonal streak of light, so the pane reads as glass.
    const sheen = c.createLinearGradient(w * 0.2, 0, w * 0.2 + h * 0.75, h * 0.75);
    sheen.addColorStop(0.2, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.28)');
    sheen.addColorStop(0.8, 'rgba(255, 255, 255, 0)');
    c.fillStyle = sheen;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#30353c';
    c.lineWidth = 0.07;
    c.strokeRect(0.02, 0.02, w - 0.04, h - 0.04);
    c.lineWidth = 0.05;
    c.strokeStyle = '#d9622b';
    c.strokeRect(w / 2 - 0.305, h - 0.17 - 0.46, 0.61, 0.46);
  });
}

/** Soft round shadow, used for contact and for tracking the ball in flight. */
export function blobTexture(): Texture {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(48, 26, 12, 1)');
    g.addColorStop(0.45, 'rgba(48, 26, 12, 0.6)');
    g.addColorStop(1, 'rgba(48, 26, 12, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}

export function buildCourt(anisotropy: number): Group {
  const group = new Group();

  const floor = floorTexture(1024);
  floor.anisotropy = anisotropy;
  const top = new Mesh(new PlaneGeometry(WIDTH, DEPTH), new MeshStandardMaterial({ map: floor, roughness: 0.62 }));
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, 0, (SLAB.z0 + SLAB.z1) / 2);
  top.receiveShadow = true;
  group.add(top);

  const slab = new Mesh(
    new BoxGeometry(WIDTH, SLAB.height, DEPTH),
    new MeshLambertMaterial({ color: 0xc99a68 }),
  );
  slab.position.set(0, -SLAB.height / 2 - 0.004, top.position.z);
  slab.castShadow = true;
  group.add(slab);

  // The page itself, there only to catch shadows.
  const page = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.13 }));
  page.rotation.x = -Math.PI / 2;
  page.position.y = -SLAB.height;
  page.receiveShadow = true;
  group.add(page);

  group.add(buildHoop());
  return group;
}

function buildHoop(): Group {
  const hoop = new Group();
  const steel = new MeshLambertMaterial({ color: 0x3a4048 });
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    hoop.add(mesh);
    return mesh;
  };

  const glass = new Mesh(
    new PlaneGeometry(BOARD.halfW * 2, BOARD.y1 - BOARD.y0),
    new MeshBasicMaterial({ map: boardTexture(), transparent: true, side: DoubleSide, depthWrite: false }),
  );
  add(glass, 0, (BOARD.y0 + BOARD.y1) / 2, BOARD.z).castShadow = false;

  const orange = new MeshLambertMaterial({ color: 0xe8622a, emissive: 0x3a1204 });
  const ring = new Mesh(new TorusGeometry(RIM.r, RIM.tube, 10, 48), orange);
  ring.rotation.x = Math.PI / 2;
  add(ring, RIM.x, RIM.y, RIM.z);
  const gap = NECK.z1 - BOARD.z;
  add(
    new Mesh(new BoxGeometry(NECK.halfW * 2, NECK.y1 - NECK.y0, gap), orange),
    0, (NECK.y0 + NECK.y1) / 2, BOARD.z + gap / 2,
  );

  // Stanchion: a padded base, one clean post, one arm reaching over the baseline.
  const baseZ = -0.62;
  add(new Mesh(new CylinderGeometry(0.075, 0.09, 3.3, 16), steel), 0, 1.65, baseZ);
  const reach = BOARD.z - BOARD.depth - baseZ;
  const beam = add(new Mesh(new BoxGeometry(0.1, 0.12, Math.hypot(reach, 0.25)), steel), 0, 3.32, baseZ + reach / 2);
  beam.rotation.x = -Math.atan2(0.2, reach);
  add(new Mesh(new BoxGeometry(0.62, 0.05, 0.05), steel), 0, 3.42, BOARD.z - BOARD.depth);
  add(new Mesh(new BoxGeometry(0.7, 0.1, 0.62), steel), 0, 0.05, baseZ);
  add(new Mesh(new CylinderGeometry(0.15, 0.15, 1.5, 20), new MeshLambertMaterial({ color: 0x23272e })), 0, 0.85, baseZ);
  return hoop;
}

/** A leather ball with real seams: two great circles and two curved panels. */
export function buildBall(): Mesh {
  const map = paint(512, 256, (c) => {
    c.fillStyle = '#d8702f';
    c.fillRect(0, 0, 512, 256);
    const rand = seeded(5);
    for (let i = 0; i < 5000; i++) {
      c.fillStyle = `rgba(${rand() > 0.5 ? '255, 180, 120' : '110, 45, 12'}, 0.13)`;
      c.fillRect(rand() * 512, rand() * 256, 1.6, 1.6);
    }
    c.fillStyle = '#27180f';
    const dot = (x: number, y: number, z: number) => {
      const lon = Math.atan2(z, x) / (Math.PI * 2) + 0.5;
      const lat = Math.acos(y) / Math.PI;
      const squash = Math.max(Math.sin(lat * Math.PI), 0.04);
      c.beginPath();
      c.ellipse(lon * 512, lat * 256, 3.4 / squash, 3.4, 0, 0, Math.PI * 2);
      c.fill();
    };
    for (let i = 0; i < 1400; i++) {
      const a = (i / 1400) * Math.PI * 2;
      const s = Math.sin(a);
      const k = Math.cos(a);
      dot(k, 0, s);
      dot(0, k, s);
      const r = Math.sin(0.86);
      for (const side of [-1, 1]) dot(side * Math.cos(0.86), r * k, r * s);
    }
  });
  map.wrapS = RepeatWrapping;
  // Casts no sun shadow: the round one straight below it is what tracks the arc.
  return new Mesh(new SphereGeometry(BALL_R, 32, 24), new MeshStandardMaterial({ map, roughness: 0.75 }));
}
