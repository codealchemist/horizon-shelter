// Side-by-side stats for GLB files: node art/sculta/compare/glbstats.mjs a.glb b.glb ...
// Reads only the JSON chunk (no geometry decoding). "sidecar parts" counts the entries of the model's parts sidecar
// (NAME.parts.json beside the .glb), where the game finds lights, spinning parts and the scan beam start.
import { existsSync, readFileSync } from 'node:fs';

const stats = (f) => {
  const b = readFileSync(f);
  if (b.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${f}: not a GLB file`);
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  let verts = 0, tris = 0, prims = 0;
  const attrs = new Set();
  for (const m of j.meshes ?? []) for (const p of m.primitives) {
    prims++;
    Object.keys(p.attributes).forEach((a) => attrs.add(a));
    const n = j.accessors[p.attributes.POSITION].count;
    verts += n;
    tris += (p.indices != null ? j.accessors[p.indices].count : n) / 3;
  }
  const side = f.replace(/\.glb$/, '.parts.json');
  const parts = existsSync(side) ? JSON.parse(readFileSync(side, 'utf8')).parts?.length ?? 0 : 'no sidecar';
  return {
    'file size': `${Math.round(b.length / 1024)} KB`, triangles: tris.toLocaleString('en'), vertices: verts.toLocaleString('en'),
    'meshes / nodes': `${j.meshes?.length ?? 0} / ${j.nodes?.length ?? 0}`, primitives: prims, materials: j.materials?.length ?? 0,
    attributes: [...attrs].sort().join(', '), 'sidecar parts': parts,
  };
};

const files = process.argv.slice(2);
const cols = files.map(stats);
const head = files.map((f) => f.split('/').slice(-2, -1)[0] || f);
const rows = Object.keys(cols[0]);
const w = Math.max(...rows.map((r) => r.length));
console.log(`| ${''.padEnd(w)} | ${head.join(' | ')} |`);
console.log(`|${'-'.repeat(w + 2)}|${head.map((h) => '-'.repeat(h.length + 2)).join('|')}|`);
for (const r of rows) console.log(`| ${r.padEnd(w)} | ${cols.map((c, i) => String(c[r]).padEnd(head[i].length)).join(' | ')} |`);
