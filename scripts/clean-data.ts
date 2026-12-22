import * as path from 'path';
import { runFullCleaningPipeline, writeCleaningOutputs } from '../src/lib/clean';

function main() {
  const rootDir = process.cwd();
  const outDir = path.join(rootDir, 'data', 'output');

  console.log('Running Indrayani Distributor data cleaning pipeline...');
  const { buyers, products, reviewItems, summary } = runFullCleaningPipeline(rootDir);
  writeCleaningOutputs(outDir, buyers, products, reviewItems);

  console.log('\n====================================================================');
  console.log('CLEANING SUMMARY');
  console.log('====================================================================');
  console.log(`Buyers input rows      : ${summary.buyersInput}`);
  console.log(`Buyers cleaned output  : ${summary.buyersCleaned}`);
  console.log(`Buyers dropped         : ${summary.buyersDropped}`);
  console.log(`Buyers merged (dups)   : ${summary.buyersMerged}`);
  console.log('--------------------------------------------------------------------');
  console.log(`Products input rows    : ${summary.productsInput}`);
  console.log(`Products cleaned output: ${summary.productsCleaned}`);
  console.log(`Products dropped       : ${summary.productsDropped}`);
  console.log(`Products merged (dups) : ${summary.productsMerged}`);
  console.log('--------------------------------------------------------------------');
  console.log(`Review-needed entries  : ${summary.reviewItemsCount}`);
  console.log(`Output written to      : ${outDir}`);
  console.log('  - cleaned-buyers.csv');
  console.log('  - cleaned-products.csv');
  console.log('  - review-needed.csv');
  console.log('====================================================================');

  // Breakdown of review items by entity & action
  const breakdown = new Map<string, number>();
  for (const item of reviewItems) {
    const key = `${item.entity_type}:${item.action} (${item.reason.split('->')[0].split('(')[0].trim()})`;
    breakdown.set(key, (breakdown.get(key) || 0) + 1);
  }
  console.log('\nReview Breakdown:');
  for (const [k, v] of Array.from(breakdown.entries()).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(v).padStart(5, ' ')}  ${k}`);
  }
}

main();
