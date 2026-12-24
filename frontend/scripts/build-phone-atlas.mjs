/**
 * Builds phone-sized copies of the Body Explorer atlases.
 *
 * Every part, id, name and concept is kept, so search, selection and layers work the same. Only the
 * triangle count drops, and positions are rounded to about 0.1 mm so they compress better. The file
 * format matches the full atlas, so AnatomyScene loads either one.
 *
 *   node frontend/scripts/build-phone-atlas.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";

const models = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/models");
const CHUNK_BYTES = 1_500_000;
const POSITION_STEP = 2 ** -13;
/** The skin is the silhouette and the first thing on screen, so it keeps more detail. */
const RATIO = { integumentary: 0.3, default: 0.12 };
const MIN_TRIANGLES = 40;

await MeshoptSimplifier.ready;

function simplify(positions, indices, system) {
  const ratio = RATIO[system] ?? RATIO.default;
  const target = Math.min(indices.length, Math.max(MIN_TRIANGLES * 3, Math.floor((indices.length * ratio) / 3) * 3));
  for (const error of [0.01, 0.03, 0.08]) {
    const [out] = MeshoptSimplifier.simplify(indices, positions, 3, target, error);
    if (out.length > 0 && (out.length <= target * 1.4 || error === 0.08)) return out;
  }
  return indices;
}

for (const [source, output] of [["atlas", "atlas-phone"], ["female-atlas", "female-atlas-phone"]]) {
  const atlas = JSON.parse(readFileSync(path.join(models, `${source}.json`), "utf8"));
  const buffers = atlas.chunks.map((chunk) => {
    const file = readFileSync(path.join(models, path.basename(chunk.url)));
    return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  });

  const chunks = [];
  let blobs = [];
  let size = 0;
  let triangles = 0;
  let total = 0;
  const push = (typed) => {
    const at = size;
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const padding = (4 - (bytes.length % 4)) % 4;
    blobs.push(bytes, Buffer.alloc(padding));
    size += bytes.length + padding;
    return at;
  };
  const flush = () => {
    if (!size) return;
    const raw = Buffer.concat(blobs);
    const packed = gzipSync(raw, { level: 9 });
    const url = `/models/${output}-${chunks.length}.bin.gz`;
    writeFileSync(path.join(models, path.basename(url)), packed);
    chunks.push({ url, bytes: raw.length, gzip: url, gzipBytes: packed.length });
    total += packed.length;
    blobs = [];
    size = 0;
  };

  // Group systems together so the layers shown first arrive in the fewest files.
  const order = atlas.parts.map((_, i) => i).sort((a, b) => atlas.parts[a].system.localeCompare(atlas.parts[b].system) || a - b);
  const parts = new Array(atlas.parts.length);
  let system = null;
  for (const i of order) {
    const part = atlas.parts[i];
    if (size > CHUNK_BYTES || (system !== null && system !== part.system && size > CHUNK_BYTES / 4)) flush();
    system = part.system;
    const buffer = buffers[part.chunk];
    const positions = new Float32Array(buffer, part.positions, part.vertexCount * 3);
    const normals = new Int16Array(buffer, part.normals, part.vertexCount * 3);
    const simplified = simplify(positions, new Uint32Array(buffer, part.indices, part.indexCount), part.system);

    const remap = new Map();
    const p = [];
    const n = [];
    const indices = new Uint32Array(simplified.length);
    simplified.forEach((vertex, at) => {
      let next = remap.get(vertex);
      if (next === undefined) {
        next = remap.size;
        remap.set(vertex, next);
        for (let axis = 0; axis < 3; axis++) {
          p.push(Math.round(positions[vertex * 3 + axis] / POSITION_STEP) * POSITION_STEP);
          n.push(Math.max(-32512, Math.min(32512, Math.round(normals[vertex * 3 + axis] / 256) * 256)));
        }
      }
      indices[at] = next;
    });
    triangles += indices.length / 3;
    parts[i] = {
      ...part,
      chunk: chunks.length,
      positions: push(new Float32Array(p)),
      normals: push(new Int16Array(n)),
      indices: push(indices),
      vertexCount: remap.size,
      indexCount: indices.length,
    };
  }
  flush();
  writeFileSync(path.join(models, `${output}.json`), JSON.stringify({ ...atlas, parts, chunks, triangles }));
  console.log(`${output}: ${atlas.triangles} -> ${triangles} triangles, ${chunks.length} files, ${(total / 1e6).toFixed(1)} MB gzipped`);
}
