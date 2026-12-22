import dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config();

async function main() {
  const email = (process.argv[2] || process.env.ADMIN_EMAIL || '').trim();
  const password = process.env.ADMIN_INITIAL_PASSWORD || '';

  if (!email) {
    console.error('Missing admin email. Set ADMIN_EMAIL in .env.local or pass as the first argument.');
    process.exit(1);
  }

  if (!password || password.length < 8) {
    console.error(
      'Missing or weak password. Set ADMIN_INITIAL_PASSWORD (min 8 chars) in .env.local before running setup:admin.'
    );
    process.exit(1);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

  if (!url || !serviceKey) {
    console.error('Missing Supabase URL or service key in environment.');
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: listData, error: listErr } = await supabase.auth.admin.listUsers();
  if (listErr) {
    console.error('Failed to list users:', listErr.message);
    process.exit(1);
  }

  const existing = listData.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  let userId: string;

  if (existing) {
    const { data: updated, error: updErr } = await supabase.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      app_metadata: { ...(existing.app_metadata || {}), role: 'admin' },
    });
    if (updErr || !updated.user) {
      console.error('Failed to update admin user:', updErr?.message);
      process.exit(1);
    }
    userId = updated.user.id;
    console.log(`Updated existing admin user (${userId}).`);
  } else {
    const { data: created, error: crtErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: 'admin' },
    });
    if (crtErr || !created.user) {
      console.error('Failed to create admin user:', crtErr?.message);
      process.exit(1);
    }
    userId = created.user.id;
    console.log(`Created new admin user (${userId}).`);
  }

  const { error: mapErr } = await supabase
    .from('admin_users')
    .upsert({ user_id: userId, email: email.toLowerCase() }, { onConflict: 'user_id' });

  if (mapErr) {
    console.error('Warning: failed to upsert admin_users row:', mapErr.message);
  } else {
    console.log('Synced admin_users table.');
  }
}

main();
