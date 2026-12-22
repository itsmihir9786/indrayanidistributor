import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { entityTypeSchema, processUploadedWorkbook } from '@/lib/import/run-sheet-import';
import { upsertBuyers, upsertProducts } from '@/lib/import/upsert';
import { logAndSanitizeError } from '@/lib/security/safe-error';

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const ALLOWED_EXT = /\.(xlsx|xls|csv)$/i;

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: admin access required' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const entityTypeRaw = formData.get('entityType');
    const sheetNameRaw = formData.get('sheetName');
    const mappingRaw = formData.get('mapping');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Missing uploaded file' }, { status: 400 });
    }
    if (!ALLOWED_EXT.test(file.name)) {
      return NextResponse.json({ error: 'Only .xlsx, .xls, and .csv files are supported' }, { status: 400 });
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'File size exceeds 15 MB limit' }, { status: 400 });
    }

    const parsedType = entityTypeSchema.safeParse(entityTypeRaw);
    if (!parsedType.success) {
      return NextResponse.json({ error: 'Invalid entityType (must be buyers or products)' }, { status: 400 });
    }

    let customMapping: Record<string, string | string[]> | undefined;
    if (typeof mappingRaw === 'string' && mappingRaw.trim()) {
      customMapping = JSON.parse(mappingRaw);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const processed = processUploadedWorkbook({
      buffer,
      fileName: file.name,
      entityType: parsedType.data,
      sheetName: typeof sheetNameRaw === 'string' && sheetNameRaw ? sheetNameRaw : undefined,
      customMapping,
    });

    if (parsedType.data === 'buyers') {
      const summary = await upsertBuyers(processed.cleanedBuyers || [], {
        sourceFile: file.name,
        importedBy: admin.id,
      });
      return NextResponse.json({
        summary,
        cleaningSummary: processed.summary,
      });
    }

    const summary = await upsertProducts(processed.cleanedProducts || [], {
      sourceFile: file.name,
      importedBy: admin.id,
    });
    return NextResponse.json({
      summary,
      cleaningSummary: processed.summary,
    });
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/import/commit',
      err,
      'Import failed while writing records.'
    );
  }
}
