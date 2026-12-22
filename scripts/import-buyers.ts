import dotenv from 'dotenv';
import * as path from 'path';
import { loadCleanedBuyersCsv } from '../src/lib/import/csv-loader';
import { upsertBuyers } from '../src/lib/import/upsert';

dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config();

async function main() {
  const customFile = process.argv.find((a, idx) => process.argv[idx - 1] === '--file');
  const filePath = customFile
    ? path.resolve(customFile)
    : path.join(process.cwd(), 'data', 'output', 'cleaned-buyers.csv');

  console.log(`Loading cleaned buyers from: ${filePath}`);
  const buyers = loadCleanedBuyersCsv(filePath);
  console.log(`Parsed ${buyers.length} buyer records. Starting idempotent upsert...`);

  const summary = await upsertBuyers(buyers, {
    sourceFile: path.basename(filePath),
  });

  console.log('\n=== BUYERS IMPORT SUMMARY ===');
  console.log(`Total rows : ${summary.totalRows}`);
  console.log(`Inserted   : ${summary.insertedCount}`);
  console.log(`Updated    : ${summary.updatedCount}`);
  console.log(`Skipped    : ${summary.skippedCount}`);
  console.log(`Errors     : ${summary.errorCount}`);
  if (summary.errors.length > 0) {
    console.log('First errors:', summary.errors.slice(0, 10));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Import failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
