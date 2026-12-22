import dotenv from 'dotenv';
import * as path from 'path';
import { loadCleanedProductsCsv } from '../src/lib/import/csv-loader';
import { upsertProducts } from '../src/lib/import/upsert';

dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config();

async function main() {
  const customFile = process.argv.find((a, idx) => process.argv[idx - 1] === '--file');
  const filePath = customFile
    ? path.resolve(customFile)
    : path.join(process.cwd(), 'data', 'output', 'cleaned-products.csv');

  console.log(`Loading cleaned products from: ${filePath}`);
  const products = loadCleanedProductsCsv(filePath);
  console.log(`Parsed ${products.length} product records. Starting idempotent upsert...`);

  const summary = await upsertProducts(products, {
    sourceFile: path.basename(filePath),
  });

  console.log('\n=== PRODUCTS IMPORT SUMMARY ===');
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
