import { NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/env';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Mitigate CSV formula injection in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

interface ExportOrderRow {
  id: string;
  created_at: string;
  status: string;
  total_estimate: number | string | null;
  subtotal_estimate?: number | string | null;
  gst_estimate?: number | string | null;
  notes: string | null;
  buyers: {
    name?: string | null;
    type?: string | null;
    grade?: string | null;
    phone?: string | null;
    city?: string | null;
    area?: string | null;
  } | null;
  order_items:
    | {
        product_name_snapshot?: string | null;
        pack_snapshot?: string | null;
        qty?: number | null;
        rate_snapshot?: number | string | null;
        gst_percent_snapshot?: number | string | null;
      }[]
    | null;
}

export async function GET() {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const headers = [
      'Order ID',
      'Created At',
      'Status',
      'Buyer Name',
      'Buyer Type',
      'Buyer Grade',
      'City',
      'Area',
      'Buyer Phone',
      'Item Name',
      'Pack',
      'Qty',
      'Rate',
      'GST %',
      'Line Total (Excl GST)',
      'Order Total Estimate',
      'Order Notes',
    ];

    const lines: string[] = [headers.map(csvCell).join(',')];

    if (!isSupabaseConfigured()) {
      const today = new Date().toISOString().slice(0, 10);
      return new NextResponse(lines.join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="indrayani-orders-${today}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const supabase = createAdminClient();
    const allOrders: ExportOrderRow[] = [];
    const batchSize = 500;

    for (let offset = 0; offset < 5000; offset += batchSize) {
      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, created_at, status, total_estimate, subtotal_estimate, gst_estimate, notes, buyers(name, type, grade, phone, city, area), order_items(product_name_snapshot, pack_snapshot, qty, rate_snapshot, gst_percent_snapshot)'
        )
        .order('created_at', { ascending: false })
        .range(offset, offset + batchSize - 1);

      if (error) {
        return logAndSanitizeError(
          'api/admin/orders/export',
          error,
          'Unable to export orders right now.'
        );
      }

      const rows = (data || []) as unknown as ExportOrderRow[];
      allOrders.push(...rows);
      if (rows.length < batchSize) break;
    }

    for (const order of allOrders) {
      const items = Array.isArray(order.order_items) ? order.order_items : [];
      if (items.length === 0) {
        lines.push(
          [
            order.id,
            order.created_at,
            order.status,
            order.buyers?.name || '',
            order.buyers?.type || '',
            order.buyers?.grade || '',
            order.buyers?.city || '',
            order.buyers?.area || '',
            order.buyers?.phone || '',
            '',
            '',
            '',
            '',
            '',
            '',
            Number(order.total_estimate || 0).toFixed(2),
            order.notes || '',
          ]
            .map(csvCell)
            .join(',')
        );
        continue;
      }

      for (const item of items) {
        const qty = Number(item.qty || 0);
        const rate = Number(item.rate_snapshot || 0);
        const gst = Number(item.gst_percent_snapshot || 0);
        const lineTotal = qty * rate;

        lines.push(
          [
            order.id,
            order.created_at,
            order.status,
            order.buyers?.name || '',
            order.buyers?.type || '',
            order.buyers?.grade || '',
            order.buyers?.city || '',
            order.buyers?.area || '',
            order.buyers?.phone || '',
            item.product_name_snapshot || '',
            item.pack_snapshot || '',
            qty,
            rate.toFixed(2),
            gst.toFixed(2),
            lineTotal.toFixed(2),
            Number(order.total_estimate || 0).toFixed(2),
            order.notes || '',
          ]
            .map(csvCell)
            .join(',')
        );
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    return new NextResponse(lines.join('\r\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="indrayani-orders-${today}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/orders/export',
      err,
      'Unable to export orders right now.'
    );
  }
}
