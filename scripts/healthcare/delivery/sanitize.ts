/**
 * Builds the stakeholder delivery edition of the Healthcare V3 dataset (owner decision of 5 Dec 2026):
 *   bun scripts/healthcare/delivery/sanitize.ts [validated dataset folder] [delivery folder]
 * The validated dataset in Files is read and never changed. The delivery edition is the same data without the fields
 * no screen shows: original budget wording, original indicator wording and the record-origin marker. The scenario is
 * not regenerated; only its reference to the structure checksum follows the edition. Refuses unless every figure and
 * every other field of every period is identical to the validated dataset.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDemoDataset } from '../../../src/lib/healthcare/demo/dataset';
import { figuresOf } from '../../../src/lib/healthcare/validation/figures';
import { unauthorizedFields, WITHHELD_FIELDS } from '../../../src/lib/healthcare/delivery/reader';

const [src = '/mnt/documents/sp-hub-2.0/healthcare-v3/dataset', out = '/mnt/documents/sp-hub-2.0/healthcare-v3/delivery-dataset'] = process.argv.slice(2);
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const die = (m: string): never => { console.error('REFUSED: ' + m); process.exit(1); };
const NAMES = ['institutional-structure.json', 'synthetic-scenario.json'] as const;
const sums = Object.fromEntries(readFileSync(join(src, 'SHA256SUMS.txt'), 'utf8').trim().split('\n').map((l) => l.trim().split(/\s+/).reverse()));
const raw = NAMES.map((n) => readFileSync(join(src, n)));
NAMES.forEach((n, i) => { if (sha(raw[i]) !== sums[n]) die(`${n} does not match its recorded checksum`); });

const structure = JSON.parse(raw[0].toString('utf8')); const layer = JSON.parse(raw[1].toString('utf8'));
let withheld = 0;
const strip = (v: unknown): void => {
  if (Array.isArray(v)) v.forEach(strip);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
    if ((WITHHELD_FIELDS as readonly string[]).includes(k)) { if (x !== null) withheld++; (v as Record<string, unknown>)[k] = null; } else strip(x);
  }
};
const cleanStructure = structuredClone(structure); strip(cleanStructure.data);
cleanStructure.checksum = { ...cleanStructure.checksum, value: sha(JSON.stringify(cleanStructure.data)) };
cleanStructure.delivery = { edition: 'stakeholder', derivedFromSha256: sums[NAMES[0]], withheldFields: [...WITHHELD_FIELDS], valuesWithheld: withheld };
const valuesWithheld = withheld;
const cleanLayer = { ...layer, structureChecksum: cleanStructure.checksum.value };
if (unauthorizedFields(cleanStructure).length || unauthorizedFields(cleanLayer).length) die('a withheld field is still present');

// Targeted reconciliation: every figure, and every field other than the withheld ones and the checksums, is unchanged.
const a = buildDemoDataset(structure, layer); const b = buildDemoDataset(cleanStructure, cleanLayer);
if (a.state !== 'ready' || b.state !== 'ready') die('a dataset edition was refused: ' + JSON.stringify([a, b].map((x) => (x.state === 'refused' ? x.problems : x.state))));
const fa = JSON.stringify(figuresOf(a.dataset.publications)), fb = JSON.stringify(figuresOf(b.dataset.publications));
if (fa !== fb) die('figures differ between the validated dataset and the delivery edition');
const neutral = (pubs: unknown) => { const c = structuredClone(pubs) as any[]; c.forEach((p) => { strip(p); p.checksum = null; }); return JSON.stringify(c); };
if (neutral(a.dataset.publications) !== neutral(b.dataset.publications)) die('a field other than the withheld ones differs');

mkdirSync(out, { recursive: true });
const files = [JSON.stringify(cleanStructure, null, 2) + '\n', JSON.stringify(cleanLayer, null, 2) + '\n'];
NAMES.forEach((n, i) => writeFileSync(join(out, n), files[i]));
writeFileSync(join(out, 'SHA256SUMS.txt'), NAMES.map((n, i) => `${sha(files[i])}  ${n}`).join('\n') + '\n');
const figures = Object.values(JSON.parse(fa) as Record<string, Record<string, unknown>>).reduce((s, f) => s + Object.keys(f).length, 0);
console.log(`delivery edition written to ${out}`);
console.log(`values withheld: ${valuesWithheld} (${WITHHELD_FIELDS.join(', ')}); periods: ${a.dataset.publications.length}; figures compared: ${figures}, different: 0; other fields different: 0`);
NAMES.forEach((n, i) => console.log(`${sha(files[i])}  ${n}  (${Buffer.byteLength(files[i])} bytes; validated source ${sums[n]})`));
