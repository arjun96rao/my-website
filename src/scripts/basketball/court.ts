import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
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
import { makeBackboardTexture, makeCourtLinesTexture, makeWoodTexture } from './textures';

export type CourtKit = {
  group: Group;
  net: Mesh;
  netBase: Float32Array;
  textures: Texture[];
  geometries: BufferGeometry[];
  materials: Material[];
};

export function createCourt(): CourtKit {
  const group = new Group();
  const textures: Texture[] = [];
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];

  const wood = makeWoodTexture();
  const lines = makeCourtLinesTexture();
  const boardMap = makeBackboardTexture();
  textures.push(wood, lines, boardMap);

  const floorGeo = new PlaneGeometry(COURT_HALF_W * 2 + 1.6, COURT_LEN + 2.2);
  const floorMat = new MeshStandardMaterial({
    map: wood,
    roughness: 0.62,
    metalness: 0.04,
  });
  const floor = new Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, COURT_LEN / 2 - 0.2);
  floor.receiveShadow = true;
  group.add(floor);

  const lineGeo = new PlaneGeometry(COURT_HALF_W * 2, COURT_LEN);
  const lineMat = new MeshBasicMaterial({
    map: lines,
    transparent: true,
    depthWrite: false,
  });
  const lineMesh = new Mesh(lineGeo, lineMat);
  lineMesh.rotation.x = -Math.PI / 2;
  lineMesh.position.set(0, 0.006, COURT_LEN / 2);
  lineMesh.receiveShadow = true;
  group.add(lineMesh);

  const apronGeo = new PlaneGeometry(28, 26);
  const apronMat = new MeshStandardMaterial({ color: 0xf4f1ea, roughness: 1, metalness: 0 });
  const apron = new Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.01, COURT_LEN / 2);
  apron.receiveShadow = true;
  group.add(apron);

  const poleMat = new MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.45, metalness: 0.35 });
  const padMat = new MeshStandardMaterial({ color: 0x2c3136, roughness: 0.7, metalness: 0.1 });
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

  const boardGeo = new BoxGeometry(1.8, BOARD_TOP - BOARD_BOTTOM, 0.04);
  const boardMat = new MeshStandardMaterial({
    map: boardMap,
    transparent: true,
    roughness: 0.18,
    metalness: 0.05,
    side: DoubleSide,
  });
  const board = new Mesh(boardGeo, boardMat);
  board.position.set(0, (BOARD_TOP + BOARD_BOTTOM) / 2, BOARD_Z);
  board.castShadow = true;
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
    lineGeo,
    apronGeo,
    poleGeo,
    armGeo,
    padGeo,
    boardGeo,
    rimGeo,
    neckGeo,
    net.geometry,
  );
  materials.push(floorMat, lineMat, apronMat, poleMat, padMat, boardMat, rimMat, net.material);

  return {
    group,
    net: net.mesh,
    netBase: net.base,
    textures,
    geometries,
    materials,
  };
}

function createNet(): {
  mesh: Mesh;
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
  base: Float32Array;
} {
  const rings = 7;
  const segs = 14;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r += 1) {
    const t = r / rings;
    const radius = RIM_RADIUS * (1 - t * 0.38);
    const y = HOOP_Y - 0.02 - t * 0.42;
    for (let s = 0; s < segs; s += 1) {
      const a = (s / segs) * Math.PI * 2 + (r % 2) * (Math.PI / segs);
      positions.push(Math.cos(a) * radius, y, HOOP_Z + Math.sin(a) * radius);
    }
  }

  for (let r = 0; r < rings; r += 1) {
    for (let s = 0; s < segs; s += 1) {
      const a = r * segs + s;
      const b = r * segs + ((s + 1) % segs);
      const c = (r + 1) * segs + s;
      const d = (r + 1) * segs + ((s + 1) % segs);
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new MeshStandardMaterial({
    color: 0xf3f0e8,
    roughness: 0.85,
    metalness: 0,
    side: DoubleSide,
    transparent: true,
    opacity: 0.88,
  });
  const mesh = new Mesh(geometry, material);
  return {
    mesh,
    geometry,
    material,
    base: new Float32Array(positions),
  };
}

export function rippleNet(net: Mesh, base: Float32Array, amount: number, time: number) {
  const pos = net.geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    const ix = i * 3;
    const y = base[ix + 1];
    const drop = (HOOP_Y - y) / 0.44;
    const wave = Math.sin(time * 18 + i * 0.7) * amount * drop * 0.07;
    pos.setXYZ(i, base[ix] + wave, y - amount * drop * 0.05, base[ix + 2] + wave * 0.6);
  }
  pos.needsUpdate = true;
}
