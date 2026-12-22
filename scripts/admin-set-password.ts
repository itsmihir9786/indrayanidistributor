import dotenv from 'dotenv';
import * as path from 'path';
import * as readline from 'readline';
import { Writable } from 'stream';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config();

const MIN_PASSWORD_LENGTH = 12;

function promptText(question: string, defaultValue = ''): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const label = defaultValue ? `${question} [${defaultValue}]: ` : `${question}: `;
    rl.question(label, (answer) => {
      rl.close();
      resolve((answer || defaultValue).trim());
    });
  });
}

function promptHiddenPassword(question: string): Promise<string> {
  return new Promise((resolve) => {
    let muted = false;
    const mutableStdout = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) {
          process.stdout.write(chunk, encoding);
        }
        callback();
      },
    });

    const rl = readline.createInterface({
      input: process.stdin,
      output: mutableStdout,
      terminal: Boolean(process.stdin.isTTY),
    });

    process.stdout.write(`${question}: `);
    muted = Boolean(process.stdin.isTTY);

    rl.question('', (answer) => {
      if (muted) process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  const defaultEmail = (process.env.ADMIN_EMAIL || '').trim();
  const email = (await promptText('Admin email', defaultEmail)).toLowerCase();

  if (!email || !email.includes('@')) {
    console.error('A valid admin email is required.');
    process.exit(1);
  }

  const newPassword = await promptHiddenPassword(
    `New password (minimum ${MIN_PASSWORD_LENGTH} characters)`
  );
  if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
    console.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
    process.exit(1);
  }

  const confirmPassword = await promptHiddenPassword('Confirm new password');
  if (newPassword !== confirmPassword) {
    console.error('Passwords do not match. No changes made.');
    process.exit(1);
  }

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  if (!url || !serviceKey) {
    console.error('Missing Supabase URL or service role key in environment (.env.local).');
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: listData, error: listErr } = await supabase.auth.admin.listUsers({
    perPage: 1000,
  });
  if (listErr) {
    console.error('Failed to look up users:', listErr.message);
    process.exit(1);
  }

  const existing = listData.users.find((u) => u.email?.toLowerCase() === email);
  let userId: string;

  if (existing) {
    const { data: updated, error: updErr } = await supabase.auth.admin.updateUserById(existing.id, {
      password: newPassword,
      email_confirm: true,
      app_metadata: { ...(existing.app_metadata || {}), role: 'admin' },
    });
    if (updErr || !updated.user) {
      console.error('Failed to update admin password:', updErr?.message || 'Unknown error');
      process.exit(1);
    }
    userId = updated.user.id;
    console.log(`Updated password for existing admin account (${email}).`);
  } else {
    const { data: created, error: crtErr } = await supabase.auth.admin.createUser({
      email,
      password: newPassword,
      email_confirm: true,
      app_metadata: { role: 'admin' },
    });
    if (crtErr || !created.user) {
      console.error('Failed to create admin account:', crtErr?.message || 'Unknown error');
      process.exit(1);
    }
    userId = created.user.id;
    console.log(`Created admin account (${email}).`);
  }

  const { error: mapErr } = await supabase
    .from('admin_users')
    .upsert({ user_id: userId, email }, { onConflict: 'user_id' });

  if (mapErr) {
    console.error('Warning: failed to sync admin_users table:', mapErr.message);
  } else {
    console.log('Admin account synced in admin_users.');
  }
}

main().catch((err) => {
  console.error('Error:', err instanceof Error ? err.message : 'Unexpected failure');
  process.exit(1);
});
