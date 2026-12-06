/**
 * Builds the offline demonstration dataset in Files (never in the repository):
 *   bun scripts/healthcare/build-dataset.ts <authorized export.json> <expected sha256> [output folder]
 * 1. checks the export's SHA-256 and internal counts; 2. stores it unchanged; 3. generates the synthetic layer
 * by rules; 4. assembles and validates every Contract 2 period; 5. writes checksums. Refuses on any failure.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assembleDataset } from '../../src/lib/healthcare/contract/assemble';
import { loadInstitutionalStructure } from '../../src/lib/healthcare/demo/institutional/load';
import { DEMO_RULES, generateScenario } from '../../src/lib/healthcare/demo/synthetic/generate';

const [exportPath, expected, outDir = '/mnt/documents/sp-hub-2.0/healthcare-v3/dataset'] = process.argv.slice(2);
if (!exportPath || !expected) { console.error('usage: build-dataset.ts <export.json> <sha256> [output folder]'); process.exit(2); }
const bytes = readFileSync(exportPath);
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
if (sha(bytes) !== expected) { console.error('REFUSED: the export does not match the expected SHA-256'); process.exit(1); }
const loaded = loadInstitutionalStructure(JSON.parse(bytes.toString('utf8')));
if (!loaded.ok) { console.error('REFUSED: ' + loaded.problems.join('; ')); process.exit(1); }
const GENERATED_AT = '2026-12-05T00:00:00Z';
const layer = generateScenario(loaded.structure, GENERATED_AT, DEMO_RULES);
const assembled = assembleDataset(loaded.structure, layer);
if (!assembled.ok) { console.error('REFUSED: ' + assembled.problems.slice(0, 20).join('\n')); process.exit(1); }
mkdirSync(outDir, { recursive: true });
const layerText = JSON.stringify(layer);
writeFileSync(join(outDir, 'institutional-structure.json'), bytes);
writeFileSync(join(outDir, 'synthetic-scenario.json'), layerText);
writeFileSync(join(outDir, 'SHA256SUMS.txt'), `${sha(bytes)}  institutional-structure.json\n${sha(layerText)}  synthetic-scenario.json\n`);
console.log('structure', JSON.stringify(loaded.structure.counts));
for (const e of assembled.dataset.publications) console.log(e.publication.idempotencyKey, e.period.reportingMode, JSON.stringify(e.completeness));
console.log('written to', outDir);
