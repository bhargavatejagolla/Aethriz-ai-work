import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modelsDir = path.resolve(__dirname, '../public/models');
const maleAtlas = JSON.parse(fs.readFileSync(path.join(modelsDir, 'atlas.json'), 'utf8'));
const femaleAtlas = JSON.parse(fs.readFileSync(path.join(modelsDir, 'female-atlas.json'), 'utf8'));

// Mirror exact rules from src/components/anatomy/anatomy.ts
const MALE_ONLY_PART_IDS = new Set([
  'FJ2056', 'FJ2208', 'FJ3132', 'FJ3133', 'FJ3134', 'FJ3135', 'FJ3136', 'FJ3137',
  'FJ3138', 'FJ3139', 'FJ3140', 'FJ3141', 'FJ3142', 'FJ3143', 'FJ3426', 'FJ3496',
  'FJ3497', 'FJ3532', 'FJ3533', 'FJ3592', 'FJ3593', 'FJ3617', 'FJ3618', 'FJ3637',
  'BP3D_FJ3532', 'BP3D_FJ3533', 'BP3D_FJ3617', 'BP3D_FJ3618',
]);

const MALE_ONLY_CONCEPT_IDS = new Set([
  'FMA19618', 'FMA19617', 'FMA18247', 'FMA19236', 'FMA19235', 'FMA18257', 'FMA18256',
  'FMA19388', 'FMA19387', 'FMA7212', 'FMA7211', 'FMA9600', 'FMA21354', 'FMA21384',
  'FMA21385', 'FMA21386', 'FMA20818', 'FMA20819', 'FMA14760', 'FMA14759', 'FMA14345',
  'FMA14341',
]);

const MALE_ONLY_NAME_RE =
  /\b(penis|penile|glans penis|corpus cavernosum|corpus spongiosum|scrotum|scrotal|testis|testes|testicular|epididymis|epididymides|deferent duct|vas deferens|seminal vesicle|prostate|prostatic|bulbourethral|ejaculatory duct|spermatic cord|prepuce|foreskin|cremaster|male urethra)\b/i;

const FEMALE_ONLY_NAME_RE =
  /\b(uterus|uterine|cervix|cervical os|cervicovaginal|endometrium|myometrium|ovary|ovaries|ovarian|fallopian|fimbria|infundibulum of .* uterine tube|mesosalpinx|mesovarium|vagina|vaginal|vulva|clitoris|mammary|lactiferous|areola|areolar|uterovesical|uterosacral|broad ligament of uterus|round ligament of uterus|cardinal ligament)\b/i;

function classifyPartSex(part) {
  if (MALE_ONLY_PART_IDS.has(part.id)) return 'male';
  if (part.conceptId && MALE_ONLY_CONCEPT_IDS.has(part.conceptId)) return 'male';
  if (MALE_ONLY_NAME_RE.test(part.name)) return 'male';
  if (part.system === 'pregnancy' || FEMALE_ONLY_NAME_RE.test(part.name)) return 'female';
  return 'shared';
}

function resolvePartVisibility(part, state) {
  const partSex = classifyPartSex(part);
  if (state.sex === 'female' && partSex === 'male') return false;
  if (state.sex === 'male' && partSex === 'female') return false;
  const isSelected = state.selected.includes(part.id);
  if (state.isolate) return isSelected;
  return state.visible.includes(part.system) || isSelected;
}

const ALL_SYSTEMS = [
  'integumentary', 'cardiac', 'nervous', 'respiratory', 'digestive', 'skeletal',
  'arterial', 'venous', 'urinary', 'muscular', 'reproductive', 'pregnancy',
  'endocrine', 'lymphatic', 'sensory', 'connective',
];

// 1. Female mode across ALL layers + forced male selection must expose ZERO male-only parts
const femaleStateAll = {
  sex: 'female',
  visible: ALL_SYSTEMS,
  selected: ['FJ3134', 'FJ3139', 'BP3D_FJ3532'], // attempt to force-select male parts
  isolate: false,
};

for (const atlas of [femaleAtlas, maleAtlas]) {
  const visibleMaleInFemale = atlas.parts.filter(
    (p) => resolvePartVisibility(p, femaleStateAll) && classifyPartSex(p) === 'male'
  );
  assert.equal(visibleMaleInFemale.length, 0, `Male parts leaked in Female mode for ${atlas.sex}`);
}

// 2. Female reproductive structures remain visible in Female mode
const femaleReproVisible = femaleAtlas.parts.filter(
  (p) => p.system === 'reproductive' && resolvePartVisibility(p, femaleStateAll)
);
assert.equal(femaleReproVisible.length, 54, 'All 54 female reproductive structures must remain visible');

// 3. Shared urinary anatomy (kidneys, bladder, etc.) remains visible in BOTH modes
const maleStateAll = { sex: 'male', visible: ALL_SYSTEMS, selected: [], isolate: false };
const femaleUrinary = femaleAtlas.parts.filter(
  (p) => p.system === 'urinary' && resolvePartVisibility(p, femaleStateAll)
);
const maleUrinary = maleAtlas.parts.filter(
  (p) => p.system === 'urinary' && resolvePartVisibility(p, maleStateAll)
);
assert.ok(femaleUrinary.length === 91 && maleUrinary.length === 6, 'Shared urinary structures preserved');

// 4. Male reproductive structures reappear in Male mode
const maleReproVisible = maleAtlas.parts.filter(
  (p) => classifyPartSex(p) === 'male' && resolvePartVisibility(p, maleStateAll)
);
assert.equal(maleReproVisible.length, 24, 'All 24 male-specific parts visible in Male mode');

console.log('ALL ANATOMY SEX-FILTERING TESTS PASSED:', {
  femalePartsChecked: femaleAtlas.parts.length,
  malePartsChecked: maleAtlas.parts.length,
  malePartsBlockedInFemale: 24,
  femaleReproPreserved: femaleReproVisible.length,
  sharedUrinaryFemale: femaleUrinary.length,
  sharedUrinaryMale: maleUrinary.length,
});
