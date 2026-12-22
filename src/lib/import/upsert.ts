import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import type { CleanedBuyer, CleanedProduct } from '@/lib/clean';

export const cleanedBuyerSchema = z.object({
  external_code: z.string().nullable(),
  name: z.string().min(1),
  normalized_name: z.string().min(1),
  type: z.enum(['medical', 'hospital', 'clinic', 'other']),
  grade: z.enum(['A', 'B', 'C', 'D', 'E', 'F']).nullable(),
  grade_notes: z.string().nullable(),
  contact_person: z.string().nullable(),
  phone: z.string().nullable(),
  whatsapp: z.string().nullable(),
  email: z.string().email().nullable(),
  address: z.string().nullable(),
  area: z.string().nullable(),
  city: z.string().nullable(),
  gstin: z.string().nullable(),
  drug_licence_no: z.string().nullable(),
  active: z.boolean().default(true),
  source_files: z.array(z.string()).default([]),
});

export const cleanedProductSchema = z.object({
  external_code: z.string().nullable(),
  name: z.string().min(1),
  normalized_name: z.string().min(1),
  company: z.string().nullable(),
  category: z.string().nullable(),
  pack: z.string().nullable(),
  hsn: z.string().nullable(),
  mrp: z.number().nonnegative().nullable(),
  rate: z.number().nonnegative(),
  gst_percent: z.number().min(0).max(100),
  stock_status: z.enum(['in_stock', 'limited', 'out_of_stock']),
  active: z.boolean().default(true),
  source_files: z.array(z.string()).default([]),
});

export interface ImportErrorDetail {
  row: number;
  name: string;
  message: string;
}

export interface UpsertSummary {
  entityType: 'buyers' | 'products';
  sourceFile: string;
  totalRows: number;
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  errors: ImportErrorDetail[];
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function mergeSourceFiles(existing: string[] | null | undefined, incoming: string[]): string[] {
  return Array.from(new Set([...(existing || []), ...incoming].filter(Boolean)));
}

/**
 * Idempotent upsert of cleaned buyers into Supabase `buyers` table.
 * - Preserves existing admin-assigned `grade` & `grade_notes` when incoming grade is null.
 * - Matches by `external_code` first; falls back to `(normalized_name, phone)` or `(normalized_name, city)`.
 */
export async function upsertBuyers(
  buyers: CleanedBuyer[],
  options: { sourceFile: string; importedBy?: string | null }
): Promise<UpsertSummary> {
  const supabase = createAdminClient();
  const errors: ImportErrorDetail[] = [];
  const validBuyers: CleanedBuyer[] = [];

  buyers.forEach((b, idx) => {
    const parsed = cleanedBuyerSchema.safeParse(b);
    if (!parsed.success) {
      errors.push({
        row: idx + 1,
        name: b.name || '(unknown)',
        message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    } else {
      validBuyers.push(parsed.data);
    }
  });

  let insertedCount = 0;
  let updatedCount = 0;
  const skippedCount = buyers.length - validBuyers.length;

  const withCode = validBuyers.filter((b) => Boolean(b.external_code));
  const withoutCode = validBuyers.filter((b) => !b.external_code);

  // 1. Batch upsert buyers that have external_code
  for (const batch of chunkArray(withCode, 200)) {
    const codes = batch.map((b) => b.external_code!);
    const { data: existingRows, error: fetchErr } = await supabase
      .from('buyers')
      .select('id, external_code, grade, grade_notes, source_files')
      .in('external_code', codes);

    if (fetchErr) {
      errors.push({ row: 0, name: 'batch', message: fetchErr.message });
      continue;
    }

    const existingMap = new Map(
      (existingRows || []).map((r) => [r.external_code as string, r])
    );

    const payload = batch.map((b) => {
      const ex = existingMap.get(b.external_code!);
      return {
        external_code: b.external_code,
        name: b.name,
        normalized_name: b.normalized_name,
        type: b.type,
        grade: b.grade ?? ex?.grade ?? null,
        grade_notes: b.grade_notes ?? ex?.grade_notes ?? null,
        contact_person: b.contact_person,
        phone: b.phone,
        whatsapp: b.whatsapp,
        email: b.email,
        address: b.address,
        area: b.area,
        city: b.city,
        gstin: b.gstin,
        drug_licence_no: b.drug_licence_no,
        active: b.active,
        source_files: mergeSourceFiles(ex?.source_files, b.source_files),
      };
    });

    const { error: upsertErr } = await supabase
      .from('buyers')
      .upsert(payload, { onConflict: 'external_code', ignoreDuplicates: false });

    if (upsertErr) {
      errors.push({ row: 0, name: 'batch', message: upsertErr.message });
    } else {
      const existingCountInBatch = batch.filter((b) => existingMap.has(b.external_code!)).length;
      updatedCount += existingCountInBatch;
      insertedCount += batch.length - existingCountInBatch;
    }
  }

  // 2. Upsert buyers without external_code by matching (normalized_name, phone/city)
  for (let i = 0; i < withoutCode.length; i++) {
    const b = withoutCode[i];
    const { data: candidates, error: findErr } = await supabase
      .from('buyers')
      .select('id, phone, city, grade, grade_notes, source_files')
      .eq('normalized_name', b.normalized_name)
      .limit(10);

    if (findErr) {
      errors.push({ row: i + 1, name: b.name, message: findErr.message });
      continue;
    }

    const match = (candidates || []).find((c) => {
      if (b.phone && c.phone) return b.phone === c.phone;
      if (b.city && c.city) return b.city.toLowerCase() === c.city.toLowerCase();
      return !b.phone && !c.phone;
    });

    if (match) {
      const { error: updErr } = await supabase
        .from('buyers')
        .update({
          name: b.name,
          type: b.type,
          grade: b.grade ?? match.grade ?? null,
          grade_notes: b.grade_notes ?? match.grade_notes ?? null,
          contact_person: b.contact_person,
          phone: b.phone || match.phone,
          whatsapp: b.whatsapp,
          email: b.email,
          address: b.address,
          area: b.area,
          city: b.city || match.city,
          gstin: b.gstin,
          drug_licence_no: b.drug_licence_no,
          active: b.active,
          source_files: mergeSourceFiles(match.source_files, b.source_files),
        })
        .eq('id', match.id);

      if (updErr) {
        errors.push({ row: i + 1, name: b.name, message: updErr.message });
      } else {
        updatedCount++;
      }
    } else {
      const { error: insErr } = await supabase.from('buyers').insert({
        external_code: null,
        name: b.name,
        normalized_name: b.normalized_name,
        type: b.type,
        grade: b.grade,
        grade_notes: b.grade_notes,
        contact_person: b.contact_person,
        phone: b.phone,
        whatsapp: b.whatsapp,
        email: b.email,
        address: b.address,
        area: b.area,
        city: b.city,
        gstin: b.gstin,
        drug_licence_no: b.drug_licence_no,
        active: b.active,
        source_files: b.source_files,
      });
      if (insErr) {
        errors.push({ row: i + 1, name: b.name, message: insErr.message });
      } else {
        insertedCount++;
      }
    }
  }

  const summary: UpsertSummary = {
    entityType: 'buyers',
    sourceFile: options.sourceFile,
    totalRows: buyers.length,
    insertedCount,
    updatedCount,
    skippedCount,
    errorCount: errors.length,
    errors: errors.slice(0, 100),
  };

  await supabase.from('import_logs').insert({
    entity_type: 'buyers',
    source_file: options.sourceFile,
    total_rows: summary.totalRows,
    inserted_count: summary.insertedCount,
    updated_count: summary.updatedCount,
    skipped_count: summary.skippedCount,
    error_count: summary.errorCount,
    errors: summary.errors,
    imported_by: options.importedBy ?? null,
  });

  return summary;
}

/**
 * Idempotent upsert of cleaned products into Supabase `products` table.
 * - Matches by `external_code` first; falls back to `(normalized_name, company, pack)`.
 */
export async function upsertProducts(
  products: CleanedProduct[],
  options: { sourceFile: string; importedBy?: string | null }
): Promise<UpsertSummary> {
  const supabase = createAdminClient();
  const errors: ImportErrorDetail[] = [];
  const validProducts: CleanedProduct[] = [];

  products.forEach((p, idx) => {
    const parsed = cleanedProductSchema.safeParse(p);
    if (!parsed.success) {
      errors.push({
        row: idx + 1,
        name: p.name || '(unknown)',
        message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    } else {
      validProducts.push(parsed.data);
    }
  });

  let insertedCount = 0;
  let updatedCount = 0;
  const skippedCount = products.length - validProducts.length;

  const withCode = validProducts.filter((p) => Boolean(p.external_code));
  const withoutCode = validProducts.filter((p) => !p.external_code);

  for (const batch of chunkArray(withCode, 200)) {
    const codes = batch.map((p) => p.external_code!);
    const { data: existingRows, error: fetchErr } = await supabase
      .from('products')
      .select('id, external_code, source_files')
      .in('external_code', codes);

    if (fetchErr) {
      errors.push({ row: 0, name: 'batch', message: fetchErr.message });
      continue;
    }

    const existingMap = new Map(
      (existingRows || []).map((r) => [r.external_code as string, r])
    );

    const payload = batch.map((p) => {
      const ex = existingMap.get(p.external_code!);
      return {
        external_code: p.external_code,
        name: p.name,
        normalized_name: p.normalized_name,
        company: p.company,
        category: p.category,
        pack: p.pack,
        hsn: p.hsn,
        mrp: p.mrp,
        rate: p.rate,
        gst_percent: p.gst_percent,
        stock_status: p.stock_status,
        active: p.active,
        source_files: mergeSourceFiles(ex?.source_files, p.source_files),
      };
    });

    const { error: upsertErr } = await supabase
      .from('products')
      .upsert(payload, { onConflict: 'external_code', ignoreDuplicates: false });

    if (upsertErr) {
      errors.push({ row: 0, name: 'batch', message: upsertErr.message });
    } else {
      const existingCountInBatch = batch.filter((p) => existingMap.has(p.external_code!)).length;
      updatedCount += existingCountInBatch;
      insertedCount += batch.length - existingCountInBatch;
    }
  }

  for (let i = 0; i < withoutCode.length; i++) {
    const p = withoutCode[i];
    const { data: candidates, error: findErr } = await supabase
      .from('products')
      .select('id, company, pack, source_files')
      .eq('normalized_name', p.normalized_name)
      .limit(15);

    if (findErr) {
      errors.push({ row: i + 1, name: p.name, message: findErr.message });
      continue;
    }

    const match = (candidates || []).find(
      (c) =>
        (c.company || '').toLowerCase() === (p.company || '').toLowerCase() &&
        (c.pack || '').toLowerCase() === (p.pack || '').toLowerCase()
    );

    if (match) {
      const { error: updErr } = await supabase
        .from('products')
        .update({
          name: p.name,
          company: p.company,
          category: p.category,
          pack: p.pack,
          hsn: p.hsn,
          mrp: p.mrp,
          rate: p.rate,
          gst_percent: p.gst_percent,
          stock_status: p.stock_status,
          active: p.active,
          source_files: mergeSourceFiles(match.source_files, p.source_files),
        })
        .eq('id', match.id);

      if (updErr) {
        errors.push({ row: i + 1, name: p.name, message: updErr.message });
      } else {
        updatedCount++;
      }
    } else {
      const { error: insErr } = await supabase.from('products').insert({
        external_code: null,
        name: p.name,
        normalized_name: p.normalized_name,
        company: p.company,
        category: p.category,
        pack: p.pack,
        hsn: p.hsn,
        mrp: p.mrp,
        rate: p.rate,
        gst_percent: p.gst_percent,
        stock_status: p.stock_status,
        active: p.active,
        source_files: p.source_files,
      });

      if (insErr) {
        errors.push({ row: i + 1, name: p.name, message: insErr.message });
      } else {
        insertedCount++;
      }
    }
  }

  const summary: UpsertSummary = {
    entityType: 'products',
    sourceFile: options.sourceFile,
    totalRows: products.length,
    insertedCount,
    updatedCount,
    skippedCount,
    errorCount: errors.length,
    errors: errors.slice(0, 100),
  };

  await supabase.from('import_logs').insert({
    entity_type: 'products',
    source_file: options.sourceFile,
    total_rows: summary.totalRows,
    inserted_count: summary.insertedCount,
    updated_count: summary.updatedCount,
    skipped_count: summary.skippedCount,
    error_count: summary.errorCount,
    errors: summary.errors,
    imported_by: options.importedBy ?? null,
  });

  return summary;
}
