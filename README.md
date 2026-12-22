# Indrayani Distributor — B2B Ordering Portal

Production B2B wholesale ordering portal for **Indrayani Distributor** (`https://www.indrayanidistributors.com`). Registered medical shops, hospitals, and clinics sign in with their shop name and shared buyer access code, browse medicines, injections, and surgical items across 18 organized categories without seeing trade rates or totals, and submit wholesale order requests for direct billing. Admins review orders (with full trade rates, GST, and grade controls), manage products/images/categories, and receive instant alerts via **Meta WhatsApp Cloud API**, direct `wa.me` links, and **Supabase Realtime**.

---

## Tech Stack

- **Framework:** Next.js 14 (App Router), TypeScript, Tailwind CSS, Radix UI primitives
- **Database, Storage & Realtime:** Supabase (PostgreSQL, Row Level Security, Storage bucket `product-images`, Realtime)
- **Authentication:** Signed `httpOnly` HMAC-SHA256 cookies for Buyer (`12h`) and Admin (`12h`) sessions with IP + DB lockout and global session revocation (`admin_sessions_revoked_at`)
- **Notifications:** Meta WhatsApp Cloud API (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`) with template-first delivery, plain-text fallback, 3x retry, sanitized `notification_logs`, and `wa.me` fallback links
- **Testing:** Vitest (`npm test`)
- **Hosting:** Vercel (`bom1` Mumbai region)

---

## 1. Local Setup

### Prerequisites
- Node.js 20+
- A [Supabase](https://supabase.com) project
- (Optional for automated Cloud API messages) Meta WhatsApp Cloud API credentials

### Install Dependencies
```bash
npm install
```

### Environment Variables
Create `.env.local` (gitignored; never commit) using the complete reference in [docs/ENV_CHECKLIST.md](docs/ENV_CHECKLIST.md).
- Set all required Supabase, session secret, shared buyer/admin password, `OWNER_WHATSAPP_NUMBER`, and `NEXT_PUBLIC_SITE_URL` variables.
- Template names default to `order_received_owner` and `order_placed_buyer`.

---

## 2. Supabase Database Setup

Open your **Supabase Dashboard → SQL Editor** and run all migrations in order:
1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_rls_and_functions.sql`
3. `supabase/migrations/0003_stage_a_settings_and_gst.sql`
4. `supabase/migrations/0004_callback_requests.sql`
5. `supabase/migrations/0005_categories_and_rules.sql`
6. `supabase/migrations/0006_product_images.sql`
7. `supabase/migrations/0007_storefront_and_buyer_settings.sql`

---

## 3. Data Cleaning, Categories & Images

Customer spreadsheets, backups, PDFs, and `.env*` files stay out of git via `.gitignore`.
- `npm run inspect:data` — Inspect raw Excel/CSV files
- `npm run clean:data` — Clean and deduplicate buyer/product datasets
- `npm run import:buyers` / `npm run import:products` — Idempotent Supabase upserts
- **`/admin/categories`** — Manage keyword/regex rules for the 18 official categories
- **`/admin/products` & `/admin/products/import-images`** — Upload individual or bulk/ZIP product images (server-side WebP resizing + EXIF auto-rotation; manual images are never overwritten)

---

## 4. Meta WhatsApp Cloud API Setup

When `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and `OWNER_WHATSAPP_NUMBER` are configured:
- Every new order, blocked inquiry, callback request, and registration request sends an automated alert to `OWNER_WHATSAPP_NUMBER`.
- Buyer order confirmations are **OFF by default** (`Send order confirmations to buyers` in `/admin/settings` → **WhatsApp**), contain **no rates or totals**, and can be enabled once your templates are approved.
- If `WHATSAPP_TOKEN` or `WHATSAPP_PHONE_NUMBER_ID` is omitted, order creation still succeeds cleanly (`status = skipped` in `notification_logs`), and admins retain `wa.me` **Send on WhatsApp** buttons and live Realtime toast alerts.

### Meta Business Manager Steps
1. Open [Meta for Developers](https://developers.facebook.com/) → **My Apps → Create App → Business** → add the **WhatsApp** product.
2. Add your business phone number under **WhatsApp → API Setup** and copy the **Phone Number ID** (`WHATSAPP_PHONE_NUMBER_ID`).
3. Create a **System User** in **Meta Business Settings → Users → System Users** with `whatsapp_business_messaging` and `whatsapp_business_management` permissions, and generate a permanent token (`WHATSAPP_TOKEN`).
4. In **WhatsApp Manager → Message Templates**, create these two **Utility** templates in **English (`en`)**:

   - **Owner Alert Template** (`WHATSAPP_TEMPLATE_OWNER` = `order_received_owner`):
     ```text
     New order {{1}} received from {{2}} ({{3}}). {{4}} items. Open: {{5}}
     ```
     Variables: `{{1}}` Order ID, `{{2}}` Buyer Name, `{{3}}` Area/City, `{{4}}` Item Count, `{{5}}` Admin Order URL.

   - **Buyer Confirmation Template** (`WHATSAPP_TEMPLATE_BUYER` = `order_placed_buyer`):
     ```text
     Hello {{1}}, your order {{2}} has been placed successfully with Indrayani Distributor. {{3}} items. We will confirm it with you shortly.
     ```
     Variables: `{{1}}` Buyer Name, `{{2}}` Order ID, `{{3}}` Item Count.

5. Use **Send test WhatsApp** in `/admin/settings` → **WhatsApp** to verify delivery to `OWNER_WHATSAPP_NUMBER`.

---

## 5. Deploy to Vercel (`www.indrayanidistributors.com`)

`vercel.json` pins Serverless Functions to Mumbai (`bom1`).

1. Push `main` to the private GitHub repository.
2. In **Vercel → Project Settings → Environment Variables**, configure every server-only secret from [docs/ENV_CHECKLIST.md](docs/ENV_CHECKLIST.md) (`BUYER_SHARED_PASSWORD`, `ADMIN_LOGIN_PASSWORD`, `OWNER_WHATSAPP_NUMBER`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `BUYER_SESSION_SECRET`, `ADMIN_SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, etc.) and `NEXT_PUBLIC_*` public variables.
3. In **Vercel → Project → Settings → Domains**:
   - Attach `www.indrayanidistributors.com` to Production (no redirect).
   - Set bare `indrayanidistributors.com` to redirect **308** to `https://www.indrayanidistributors.com`.
4. In **Supabase → Authentication → URL Configuration**:
   - Set **Site URL** to `https://www.indrayanidistributors.com`.
   - Add `https://www.indrayanidistributors.com/**` and `https://indrayanidistributors.com/**` to **Redirect URLs**.
5. Redeploy Production so updated environment variables take effect.

### Go-Live Checklist
- [ ] Run migrations `0001` through `0007` in Supabase SQL Editor.
- [ ] Configure `BUYER_SHARED_PASSWORD`, strong 12+ char `ADMIN_LOGIN_PASSWORD`, and `OWNER_WHATSAPP_NUMBER` in Vercel.
- [ ] Complete Business Details (DL 20B/21B, GSTIN, address, timings, cut-off, delivery areas, return norms) in `/admin/settings`.
- [ ] Verify `/robots.txt` disallows `/admin` and `/sitemap.xml` uses `https://www.indrayanidistributors.com`.
- [ ] Delete any test orders before handing over to buyers; keep **Send order confirmations to buyers** OFF until ready for live buyer messaging.

---

## 6. Verification Commands

```bash
npm run dev          # Local dev server (http://localhost:3000)
npx tsc --noEmit     # TypeScript check
npm run lint         # ESLint check
npm test             # Run Vitest unit & security tests
npm run build        # Production Next.js build
```
