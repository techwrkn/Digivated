import { importLegacy } from '../server/v2-import.mjs';

const dryRun = process.argv.includes('--dry-run');
const write = process.argv.includes('--apply');
if (dryRun === write) throw new Error('Select exactly one of --dry-run or --apply.');

console.info(JSON.stringify(await importLegacy({ write })));
