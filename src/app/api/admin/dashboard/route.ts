import { NextResponse } from 'next/server';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createAdminClient();

  const [ordersRes, notifRes, pendingRegRes] = await Promise.all([
    supabase
      .from('orders')
      .select('id, buyer_id, status, total_estimate, created_at, buyers(id, name, grade, city)')
      .order('created_at', { ascending: false })
      .limit(500),
    supabase
      .from('notification_logs')
      .select('*')
      .eq('status', 'failed')
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('pending_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending'),
  ]);

  if (ordersRes.error) {
    return logAndSanitizeError('api/admin/dashboard', ordersRes.error, 'Unable to load dashboard metrics.');
  }

  const orders = (ordersRes.data || []) as unknown as {
    id: string;
    buyer_id: string;
    status: string;
    total_estimate: number;
    created_at: string;
    buyers: { id: string; name: string; grade: string | null; city: string | null } | null;
  }[];

  const newOrders = orders.filter((o) => o.status === 'new');
  const pendingApprovalOrders = orders.filter((o) => o.status === 'pending_approval');

  // Orders by grade
  const gradeCounts = new Map<string, { grade: string; count: number; totalValue: number }>();
  for (const g of ['A', 'B', 'C', 'D', 'E', 'F', 'Ungraded']) {
    gradeCounts.set(g, { grade: g, count: 0, totalValue: 0 });
  }
  for (const o of orders) {
    const g = o.buyers?.grade || 'Ungraded';
    const entry = gradeCounts.get(g) || { grade: g, count: 0, totalValue: 0 };
    entry.count += 1;
    entry.totalValue += Number(o.total_estimate || 0);
    gradeCounts.set(g, entry);
  }

  // Top buyers
  const buyerAgg = new Map<
    string,
    { buyerId: string; name: string; grade: string | null; city: string | null; orderCount: number; totalValue: number }
  >();
  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    const key = o.buyer_id;
    const prev = buyerAgg.get(key) || {
      buyerId: key,
      name: o.buyers?.name || 'Unknown Buyer',
      grade: o.buyers?.grade || null,
      city: o.buyers?.city || null,
      orderCount: 0,
      totalValue: 0,
    };
    prev.orderCount += 1;
    prev.totalValue += Number(o.total_estimate || 0);
    buyerAgg.set(key, prev);
  }

  const topBuyers = Array.from(buyerAgg.values())
    .sort((a, b) => b.totalValue - a.totalValue || b.orderCount - a.orderCount)
    .slice(0, 8);

  return NextResponse.json({
    counts: {
      totalOrders: orders.length,
      newOrders: newOrders.length,
      pendingApproval: pendingApprovalOrders.length,
      pendingRegistrations: pendingRegRes.count || 0,
      notificationFailures: (notifRes.data || []).length,
    },
    actionOrders: [...pendingApprovalOrders, ...newOrders].slice(0, 15),
    ordersByGrade: Array.from(gradeCounts.values()),
    topBuyers,
    notificationFailures: notifRes.data || [],
  });
}
