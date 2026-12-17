import { ok } from './setup.ts';

const THREE = await import('three');
const { SECTORS, REGIONS } = await import('../src/config.ts');
const { fbm, OX, OZ, setGroundRegions } = await import('../src/ground.ts');
const { generateRegion } = await import('../src/regions.ts');
const { SOIL } = await import('../src/soil.ts');
const { buildTerrain } = await import('../src/three/terrain.ts');

const cells = [[-1, 0], [0, 2], [0, -1], [2, 0]];
const regions = SECTORS.map((climate, i) => ({
  ...generateRegion(i + 1, cells[i][0], cells[i][1], i + 1), climate, features: [], plots: [],
}));
setGroundRegions(regions);
const mesh = buildTerrain({ x: -REGIONS.cell.w, y: -REGIONS.cell.h, w: REGIONS.cell.w * 4, h: REGIONS.cell.h * 4 });
const pos = mesh.geometry.getAttribute('position');
const colors = mesh.geometry.getAttribute('color');

function matchesSoil(x: number, y: number, soil: string) {
  let nearest = Infinity, face = -1, cx = 0, cy = 0;
  for (let i = 0; i < pos.count; i += 3) {
    const fx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3 + OX;
    const fy = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3 + OZ;
    const distance = Math.hypot(fx - x, fy - y);
    if (distance < nearest) { nearest = distance; face = i; cx = fx; cy = fy; }
  }
  const expected = new THREE.Color(soil).offsetHSL(0, 0, (fbm(cx / 70, cy / 70) - 0.5) * 0.07);
  return face >= 0 && nearest < 20 && Math.abs(colors.getX(face) - expected.r) < 1e-6
    && Math.abs(colors.getY(face) - expected.g) < 1e-6 && Math.abs(colors.getZ(face) - expected.b) < 1e-6;
}

const home = { center: [750, 500], lowlands: [750, 780], north_ridge: [750, 150], perimeter: [200, 500] };
for (const climate of SECTORS) {
  const [x, y] = home[climate];
  ok(`home ${climate} uses its shared soil`, matchesSoil(x, y, SOIL[climate]));
}
for (const r of regions) {
  const x = (r.gx + 0.5) * REGIONS.cell.w, y = (r.gy + 0.5) * REGIONS.cell.h;
  ok(`region ${r.climate} uses its shared soil`, matchesSoil(x, y, SOIL[r.climate]));
}
mesh.geometry.dispose();
mesh.material.dispose();
setGroundRegions([]);
