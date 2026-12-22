import * as path from 'path';
import {
  discoverDataFiles,
  parseWorkbookFile,
  inspectParsedSheet,
  suggestBuyerMapping,
  suggestProductMapping,
} from '../src/lib/clean';

function truncate(val: string, max = 36): string {
  if (!val) return '';
  return val.length > max ? `${val.slice(0, max - 3)}...` : val;
}

function main() {
  const rootDir = process.cwd();
  const files = discoverDataFiles(rootDir);

  console.log('====================================================================');
  console.log(`INDRAYANI DISTRIBUTOR — DATA INSPECTION REPORT (${files.length} files found)`);
  console.log('====================================================================\n');

  for (const filePath of files) {
    const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
    let sheets;
    try {
      sheets = parseWorkbookFile(filePath, rel);
    } catch (err) {
      console.log(`FILE: ${rel} — ERROR READING: ${(err as Error).message}\n`);
      continue;
    }

    for (const parsed of sheets) {
      const report = inspectParsedSheet(parsed);
      console.log(`FILE: ${report.file} | SHEET: "${report.sheet}" | KIND: ${report.detectedKind.toUpperCase()}`);
      console.log(`  Rows (data): ${report.rowCount} | Detected Header Row: ${report.headerRowIndex} | Columns: ${report.columns.length}`);

      if (report.columns.length === 0) {
        console.log('  (Empty sheet)\n');
        continue;
      }

      // Show columns that are either recognized or non-empty in sample rows
      const nonEmptyColNames = new Set<string>();
      for (const sr of report.sampleRows) {
        for (const [k, v] of Object.entries(sr)) {
          if (v && v !== '0' && v !== '0.00') nonEmptyColNames.add(k);
        }
      }

      const relevantCols = report.columns.filter(
        (c) => c.confidence !== 'low' || nonEmptyColNames.has(c.name) || report.columns.length <= 25
      );

      console.log(`  Column Meanings (showing ${relevantCols.length}/${report.columns.length} relevant/populated columns):`);
      for (const col of relevantCols.slice(0, 40)) {
        console.log(`    [${String(col.index + 1).padStart(3, ' ')}] ${col.name.padEnd(16, ' ')} -> ${col.meaning} (${col.confidence})`);
      }
      if (relevantCols.length > 40) {
        console.log(`    ... (${relevantCols.length - 40} more columns omitted)`);
      }

      if (report.detectedKind === 'buyers') {
        const bm = suggestBuyerMapping(parsed.headers);
        console.log('  Detected Buyer Mapping:', JSON.stringify(bm));
      } else if (report.detectedKind === 'products') {
        const pm = suggestProductMapping(parsed.headers);
        console.log('  Detected Product Mapping:', JSON.stringify(pm));
      }

      if (report.sampleRows.length > 0) {
        console.log(`  Sample Rows (${report.sampleRows.length}):`);
        report.sampleRows.forEach((sr, idx) => {
          const compact: Record<string, string> = {};
          for (const col of relevantCols.slice(0, 10)) {
            const val = truncate(sr[col.name] || '');
            if (val) compact[col.name] = val;
          }
          console.log(`    #${idx + 1}:`, JSON.stringify(compact));
        });
      }
      console.log('');
    }
  }
}

main();
