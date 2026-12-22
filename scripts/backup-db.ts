import dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config();

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const headerSet = new Set<string>();
  for (const row of rows) {
    for (const k of Object.keys(row)) headerSet.add(k);
  }
  const headers = Array.from(headerSet);
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
  }
  return lines.join('\n');
}

async function fetchAllRows(
  supabase: SupabaseClient,
  table: string,
  orderCol = 'created_at'
): Promise<{ rows: Record<string, unknown>[]; missingTable: boolean }> {
  const pageSize = 1000;
  let from = 0;
  const all: Record<string, unknown>[] = [];

  while (true) {
    const query = supabase
      .from(table)
      .select('*')
      .order(orderCol, { ascending: true })
      .range(from, from + pageSize - 1);

    const { data, error } = await query;
    if (error) {
      if (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        /does not exist|Could not find the table/i.test(error.message)
      ) {
        return { rows: [], missingTable: true };
      }
      // Fallback without orderCol if table doesn't have created_at
      if (/column .* does not exist/i.test(error.message) && orderCol !== 'id') {
        return fetchAllRows(supabase, table, 'id');
      }
      throw new Error(`Failed reading ${table}: ${error.message}`);
    }

    const batch = (data || []) as Record<string, unknown>[];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return { rows: all, missingTable: false };
}

function writeTableFiles(dir: string, name: string, rows: Record<string, unknown>[]) {
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(rows, null, 2), 'utf8');
  fs.writeFileSync(path.join(dir, `${name}.csv`), toCsv(rows), 'utf8');
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

  if (!url || !key) {
    throw new Error('Missing Supabase URL or service role key in .env.local');
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(process.cwd(), 'backups', stamp);
  fs.mkdirSync(backupDir, { recursive: true });

  const productsRes = await fetchAllRows(supabase, 'products', 'id');
  const buyersRes = await fetchAllRows(supabase, 'buyers', 'id');
  const ordersRes = await fetchAllRows(supabase, 'orders', 'created_at');
  const orderItemsRes = await fetchAllRows(supabase, 'order_items', 'id');
  const categoriesRes = await fetchAllRows(supabase, 'categories', 'sort_order');

  writeTableFiles(backupDir, 'products', productsRes.rows);
  writeTableFiles(backupDir, 'buyers', buyersRes.rows);
  writeTableFiles(backupDir, 'orders', ordersRes.rows);
  writeTableFiles(backupDir, 'order_items', orderItemsRes.rows);

  let categoryRows = categoriesRes.rows;
  let categoriesSource = 'categories_table';
  if (categoriesRes.missingTable) {
    categoriesSource = 'derived_from_products.category';
    const counts = new Map<string, number>();
    for (const p of productsRes.rows) {
      const cat = String(p.category || '').trim() || '(blank)';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    categoryRows = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, product_count], idx) => ({ sort_order: idx + 1, name, product_count }));
  }
  writeTableFiles(backupDir, 'categories', categoryRows);

  const manifest = {
    created_at: new Date().toISOString(),
    backup_dir: backupDir,
    counts: {
      products: productsRes.rows.length,
      buyers: buyersRes.rows.length,
      orders: ordersRes.rows.length,
      order_items: orderItemsRes.rows.length,
      categories: categoryRows.length,
    },
    categories_source: categoriesSource,
  };
  fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  console.log('Backup saved to:', backupDir);
  console.log(JSON.stringify(manifest.counts, null, 2));
}

main().catch((err) => {
  console.error('Backup failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
