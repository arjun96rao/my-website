import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShadowMaterial,
  TorusGeometry,
  type Material,
  type Texture,
} from 'three';
import {
  BOARD_BOTTOM,
  BOARD_TOP,
  BOARD_Z,
  COURT_HALF_W,
  COURT_LEN,
  HOOP_Y,
  HOOP_Z,
  RIM_RADIUS,
  RIM_TUBE,
} from './constants';
import { makeBackboardTexture, makeFloorTexture } from './textures';

export type CourtKit = {
  group: Group;
  net: LineSegments;
  netBase: Float32Array;
  netSettled: boolean;
  textures: Texture[];
  geometries: BufferGeometry[];
  materials: Material[];
};

export function createCourt(anisotropy: number): CourtKit {
  const group = new Group();
  const textures: Texture[] = [];
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];

  const floorMap = makeFloorTexture(anisotropy);
  const boardMap = makeBackboardTexture(anisotropy);
  textures.push(floorMap, boardMap);

  const floorGeo = new PlaneGeometry(COURT_HALF_W * 2, COURT_LEN);
  const floorMat = new MeshStandardMaterial({
    map: floorMap,
    roughness: 0.62,
    metalness: 0.04,
  });
  const floor = new Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, COURT_LEN / 2);
  floor.receiveShadow = true;
  group.add(floor);

  const slabGeo = new BoxGeometry(COURT_HALF_W * 2 + 0.18, 0.14, COURT_LEN + 0.18);
  const slabMat = new MeshStandardMaterial({ color: 0xb98d5a, roughness: 0.78, metalness: 0.02 });
  const slab = new Mesh(slabGeo, slabMat);
  slab.position.set(0, -0.07, COURT_LEN / 2);
  slab.receiveShadow = true;
  slab.castShadow = true;
  group.add(slab);

  const catcherGeo = new PlaneGeometry(60, 60);
  const catcherMat = new ShadowMaterial({ opacity: 0.12 });
  const catcher = new Mesh(catcherGeo, catcherMat);
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.set(0, -0.141, COURT_LEN / 2);
  catcher.receiveShadow = true;
  group.add(catcher);

  const poleMat = new MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.45, metalness: 0.35 });
  const padMat = new MeshStandardMaterial({ color: 0x2c3136, roughness: 0.7, metalness: 0.1 });
  const frameMat = new MeshStandardMaterial({ color: 0x30353c, roughness: 0.48, metalness: 0.28 });
  const poleGeo = new CylinderGeometry(0.07, 0.09, 3.35, 12);
  const pole = new Mesh(poleGeo, poleMat);
  pole.position.set(0, 1.67, 0.28);
  pole.castShadow = true;
  group.add(pole);

  const armGeo = new BoxGeometry(0.08, 0.08, 1.05);
  const arm = new Mesh(armGeo, poleMat);
  arm.position.set(0, 3.28, 0.78);
  arm.castShadow = true;
  group.add(arm);

  const padGeo = new BoxGeometry(0.42, 1.15, 0.18);
  const pad = new Mesh(padGeo, padMat);
  pad.position.set(0, 0.7, 0.28);
  pad.castShadow = true;
  group.add(pad);

  const frameGeo = new BoxGeometry(1.88, BOARD_TOP - BOARD_BOTTOM + 0.08, 0.05);
  const frame = new Mesh(frameGeo, frameMat);
  frame.position.set(0, (BOARD_TOP + BOARD_BOTTOM) / 2, BOARD_Z - 0.012);
  frame.castShadow = true;
  group.add(frame);

  const boardGeo = new BoxGeometry(1.8, BOARD_TOP - BOARD_BOTTOM, 0.04);
  const boardMat = new MeshStandardMaterial({
    map: boardMap,
    transparent: true,
    roughness: 0.12,
    metalness: 0.04,
    side: DoubleSide,
  });
  const board = new Mesh(boardGeo, boardMat);
  board.position.set(0, (BOARD_TOP + BOARD_BOTTOM) / 2, BOARD_Z);
  board.castShadow = false;
  group.add(board);

  const rimGeo = new TorusGeometry(RIM_RADIUS, RIM_TUBE, 10, 28);
  const rimMat = new MeshStandardMaterial({ color: 0xe24b2a, roughness: 0.35, metalness: 0.45 });
  const rim = new Mesh(rimGeo, rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, HOOP_Y, HOOP_Z);
  rim.castShadow = true;
  group.add(rim);

  const neckGeo = new CylinderGeometry(0.016, 0.016, 0.16, 8);
  const neck = new Mesh(neckGeo, rimMat);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, HOOP_Y, BOARD_Z + 0.1);
  group.add(neck);

  const net = createNet();
  group.add(net.mesh);

  geometries.push(
    floorGeo,
    slabGeo,
    catcherGeo,
    poleGeo,
    armGeo,
    padGeo,
    frameGeo,
    boardGeo,
    rimGeo,
    neckGeo,
    net.geometry,
  );
  materials.push(floorMat, slabMat, catcherMat, poleMat, padMat, frameMat, boardMat, rimMat, net.material);

  return {
    group,
    net: net.mesh,
    netBase: net.base,
    netSettled: true,
    textures,
    geometries,
    materials,
  };
}

function createNet(): {
  mesh: LineSegments;
  geometry: BufferGeometry;
  material: LineBasicMaterial;
  base: Float32Array;
} {
  const rings = 8;
  const segs = 12;
  const nodes: number[] = [];

  for (let r = 0; r <= rings; r += 1) {
    const t = r / rings;
    const radius = RIM_RADIUS * (1 - t * 0.42);
    const y = HOOP_Y - 0.02 - t * 0.42;
    for (let s = 0; s < segs; s += 1) {
      const a = (s / segs) * Math.PI * 2 + (r % 2) * (Math.PI / segs);
      nodes.push(Math.cos(a) * radius, y, HOOP_Z + Math.sin(a) * radius);
    }
  }

  const positions: number[] = [];
  const pushSeg = (a: number, b: number) => {
    positions.push(nodes[a * 3], nodes[a * 3 + 1], nodes[a * 3 + 2]);
    positions.push(nodes[b * 3], nodes[b * 3 + 1], nodes[b * 3 + 2]);
  };

  for (let r = 0; r < rings; r += 1) {
    for (let s = 0; s < segs; s += 1) {
      const a = r * segs + s;
      const b = r * segs + ((s + 1) % segs);
      const c = (r + 1) * segs + s;
      const d = (r + 1) * segs + ((s + 1) % segs);
      pushSeg(a, c);
      pushSeg(a, d);
      if (r === 0) pushSeg(a, b);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const material = new LineBasicMaterial({ color: 0x8f8a80 });
  const mesh = new LineSegments(geometry, material);
  return {
    mesh,
    geometry,
    material,
    base: new Float32Array(positions),
  };
}

export function rippleNet(
  net: LineSegments,
  base: Float32Array,
  amount: number,
  time: number,
  settled: boolean,
): boolean {
  if (amount <= 0.012) {
    if (!settled) {
      const pos = net.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i += 1) {
        const ix = i * 3;
        pos.setXYZ(i, base[ix], base[ix + 1], base[ix + 2]);
      }
      pos.needsUpdate = true;
    }
    return true;
  }

  const pos = net.geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    const ix = i * 3;
    const y = base[ix + 1];
    const drop = (HOOP_Y - y) / 0.44;
    const wave = Math.sin(time * 24 - drop * 8) * amount * drop * 0.055;
    pos.setXYZ(i, base[ix] + wave, y - amount * drop * 0.045, base[ix + 2] + wave * 0.55);
  }
  pos.needsUpdate = true;
  return false;
}
