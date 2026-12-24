/**
 * Builds the landing-page hero model from the full anatomy atlas.
 *
 * The hero is a ~400px decorative preview, but the atlas is tens of megabytes of clinical-detail
 * geometry. This simplifies the four systems the hero shows, drops triangles that no horizontal
 * viewing angle can see (the hero camera only orbits around the vertical axis), quantizes the rest,
 * and writes one small file. The Body Explorer keeps the full atlas.
 *
 *   node frontend/scripts/build-hero-model.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";

const models = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/models");
const SYSTEMS = ["muscular", "cardiac", "skeletal", "arterial"];
const TARGET_RATIO = Number(process.argv[2] || 0.15);
const MAX_ERROR = Number(process.argv[3] || 0.02);

await MeshoptSimplifier.ready;
const atlas = JSON.parse(readFileSync(path.join(models, "atlas.json"), "utf8"));
const chunks = atlas.chunks.map((c) => {
  const file = readFileSync(path.join(models, path.basename(c.url)));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
});

// Shared quantization grid for every system keeps the header to one scale and offset.
const parts = atlas.parts.filter((p) => SYSTEMS.includes(p.system));
const min = [Infinity, Infinity, Infinity];
const max = [-Infinity, -Infinity, -Infinity];
for (const p of parts) for (let a = 0; a < 3; a++) {
  min[a] = Math.min(min[a], p.bounds[0][a]);
  max[a] = Math.max(max[a], p.bounds[1][a]);
}
const scale = Math.max(...max.map((v, a) => v - min[a])) / 65535;

const blobs = [];
let offset = 0;
const push = (typed) => {
  const at = offset;
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const pad = (4 - (buf.length % 4)) % 4;
  blobs.push(buf, Buffer.alloc(pad));
  offset += buf.length + pad;
  return at;
};

// 1. Simplify each part on its own.
let before = 0;
const meshes = parts.map((p) => {
  const src = chunks[p.chunk];
  const pos = new Float32Array(src, p.positions, p.vertexCount * 3);
  const nor = new Int16Array(src, p.normals, p.vertexCount * 3);
  const idx = new Uint32Array(src, p.indices, p.indexCount);
  const target = Math.min(p.indexCount, Math.max(36, Math.floor((p.indexCount * TARGET_RATIO) / 3) * 3));
  let [out] = MeshoptSimplifier.simplify(idx, pos, 3, target, MAX_ERROR);
  if (out.length > target * 1.5) [out] = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target, MAX_ERROR);
  before += p.indexCount / 3;
  return { system: p.system, pos, nor, idx: out };
});

// 2. Rasterize orthographic views around the body and keep the triangles that win a pixel.
const VIEWS = 48;
const CELL = 0.0016;
const height = Math.ceil((max[1] - min[1]) / CELL) + 2;
const cx = (min[0] + max[0]) / 2;
const cz = (min[2] + max[2]) / 2;
const radius = Math.hypot(max[0] - min[0], max[2] - min[2]) / 2;
const width = Math.ceil((radius * 2) / CELL) + 2;
const total = meshes.reduce((n, m) => n + m.idx.length / 3, 0);
const seen = new Uint8Array(total);
for (let v = 0; v < VIEWS; v++) {
  const angle = (v / VIEWS) * Math.PI * 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const owner = new Int32Array(width * height).fill(-1);
  let id = 0;
  for (const m of meshes) {
    const n = m.pos.length / 3;
    const u = new Float32Array(n);
    const w = new Float32Array(n);
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = m.pos[i * 3] - cx;
      const z = m.pos[i * 3 + 2] - cz;
      u[i] = (x * cos + z * sin + radius) / CELL;
      w[i] = (m.pos[i * 3 + 1] - min[1]) / CELL;
      d[i] = z * cos - x * sin;
    }
    for (let t = 0; t < m.idx.length; t += 3, id++) {
      const a = m.idx[t], b = m.idx[t + 1], c = m.idx[t + 2];
      const area = (u[b] - u[a]) * (w[c] - w[a]) - (u[c] - u[a]) * (w[b] - w[a]);
      if (Math.abs(area) < 1e-6) continue;
      const x1 = Math.ceil(Math.max(u[a], u[b], u[c])), y1 = Math.ceil(Math.max(w[a], w[b], w[c]));
      for (let y = Math.floor(Math.min(w[a], w[b], w[c])); y <= y1; y++) {
        for (let x = Math.floor(Math.min(u[a], u[b], u[c])); x <= x1; x++) {
          const s = ((x - u[a]) * (w[c] - w[a]) - (u[c] - u[a]) * (y - w[a])) / area;
          const r = ((u[b] - u[a]) * (y - w[a]) - (x - u[a]) * (w[b] - w[a])) / area;
          if (s < -0.02 || r < -0.02 || s + r > 1.02) continue;
          const z = d[a] + s * (d[b] - d[a]) + r * (d[c] - d[a]);
          const at = y * width + x;
          if (z > depth[at]) { depth[at] = z; owner[at] = id; }
        }
      }
    }
  }
  for (const o of owner) if (o >= 0) seen[o] = 1;
}

// 3. Merge what is left per system.
let after = 0;
let base = 0;
const starts = meshes.map((m) => { const at = base; base += m.idx.length / 3; return at; });
const systems = SYSTEMS.map((system) => {
  const positions = [];
  const normals = [];
  const indices = [];
  meshes.forEach((m, mi) => {
    if (m.system !== system) return;
    const remap = new Map();
    for (let t = 0; t < m.idx.length; t++) {
      if (!seen[starts[mi] + Math.floor(t / 3)]) continue;
      const i = m.idx[t];
      let v = remap.get(i);
      if (v === undefined) {
        v = positions.length / 3;
        remap.set(i, v);
        for (let a = 0; a < 3; a++) {
          positions.push(Math.min(65535, Math.max(0, Math.round((m.pos[i * 3 + a] - min[a]) / scale))));
          normals.push(Math.round((m.nor[i * 3 + a] / 32767) * 127));
        }
      }
      indices.push(v);
    }
  });
  after += indices.length / 3;
  return {
    system,
    vertexCount: positions.length / 3,
    indexCount: indices.length,
    positions: push(new Uint16Array(positions)),
    normals: push(new Int8Array(normals)),
    indices: push(new Uint32Array(indices)),
  };
}).filter((s) => s.indexCount > 0);

const raw = Buffer.concat(blobs);
const gz = gzipSync(raw, { level: 9 });
writeFileSync(path.join(models, "hero.bin.gz"), gz);
writeFileSync(path.join(models, "hero.json"), JSON.stringify({ bytes: raw.length, scale, offset: min, systems }));
console.log(`triangles ${before} -> ${after}; ${(gz.length / 1024).toFixed(0)} KB gzipped`);
