# Indrayani Distributor — B2B Ordering Portal

A production B2B ordering portal for **Indrayani Distributor** (India). Medical shops, hospitals, and clinics search for their registered account, verify via the last 4 digits of their mobile number, browse 4,200+ pharmaceutical and surgical products, and place direct order requests (no payment gateway—payment is settled directly with the distributor). The admin receives instant alerts via **WhatsApp (Meta Cloud API / Twilio provider interface + direct `wa.me` links to `+91 9372035310`)**, and **Supabase Realtime** sound + toast notifications. Buyers can also send their order summary directly to the distributor on WhatsApp after checkout.

---

## Tech Stack

- **Framework:** Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui primitives
- **Database, Auth & Realtime:** Supabase (PostgreSQL + `pg_trgm` & `unaccent`, Row Level Security, Supabase Auth for Admin, Supabase Realtime)
- **Notifications:** WhatsApp Cloud API / Twilio behind a `WhatsAppProvider` interface (`src/lib/whatsapp/provider.ts`) plus zero-config `wa.me` order messaging to `+91 9372035310` (SMTP email alerts removed)
- **Data Cleaning & Importers:** SheetJS (`xlsx`), Zod, custom fuzzy deduplication pipeline (`src/lib/clean/`)
- **Testing:** Vitest (`npm test`)
- **Deployment:** Vercel (free `.vercel.app` domain)

---

## 1. Local Setup

### Prerequisites
- Node.js 20+
- A free [Supabase](https://supabase.com) project
- (Optional for automated Cloud API messages) Meta WhatsApp Cloud API credentials (or use zero-config direct `wa.me` WhatsApp buttons out of the box)

### Install Dependencies
```bash
npm install
```

### Configure Environment Variables
Create a local `.env.local` file (never commit `.env*` files to git) and add every variable listed in [docs/ENV_CHECKLIST.md](docs/ENV_CHECKLIST.md):

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase `anon` public key (used only for Admin Auth & Realtime) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase `service_role` secret key (**server-only**, never expose to client) |
| `BUYER_SESSION_SECRET` | Yes | Random 32+ char hex secret (`openssl rand -hex 32`) for HMAC-SHA256 signing of the 12-hour `httpOnly` buyer cookie |
| `NEXT_PUBLIC_SITE_URL` | Yes | Public app URL (`http://localhost:3000` locally, `https://your-app.vercel.app` in production) |
| `ADMIN_EMAIL` | Prod | Admin Supabase Auth login email |
| `WHATSAPP_PROVIDER` | Optional | `meta` (default) or `twilio` |
| `WHATSAPP_TOKEN` | Optional | Meta permanent System User access token (enables automated Cloud API sends) |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | Meta WhatsApp Business Phone Number ID |
| `ADMIN_WHATSAPP_NUMBER` | Optional | Distributor WhatsApp number with country code, digits only (defaults to `919372035310`) |
| `WHATSAPP_TEMPLATE_NAME` | Prod | Approved Meta template name (`indrayani_new_order_alert`) |
| `TWILIO_ACCOUNT_SID` | If Twilio | Twilio Account SID (when `WHATSAPP_PROVIDER=twilio`) |
| `TWILIO_AUTH_TOKEN` | If Twilio | Twilio Auth Token |
| `TWILIO_WHATSAPP_FROM` | If Twilio | Twilio WhatsApp sender (e.g. `whatsapp:+14155238886`) |

---

## 2. Supabase Database Setup (Migrations, RLS & Admin User)

1. Open your **Supabase Dashboard → SQL Editor** and run all migrations in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_and_functions.sql`
   - `supabase/migrations/0003_stage_a_settings_and_gst.sql`
   - `supabase/migrations/0004_callback_requests.sql`
   - `supabase/migrations/0005_categories_and_rules.sql` (18 official categories + `category_rules` table)
   - `supabase/migrations/0006_product_images.sql` (`product-images` bucket + product image columns)
2. Set or reset the admin password interactively (never stored in any file):
   ```bash
   npm run admin:set-password
   ```
   *(You can also change your password anytime from `/admin/settings` → **Change Password**, or initially create the account with `npm run setup:admin`.)*

---

## 3. Data Inspection, Cleaning & Import

Customer and product data files (`/data`, `/data/output`, `*.csv`, `*.xlsx`, `*.xls`, `*.pdf`) are excluded from git via `.gitignore`.

1. **Inspect raw Excel/CSV files:**
   ```bash
   npm run inspect:data
   ```
2. **Run cleaning & deduplication pipeline** (outputs `data/output/cleaned-buyers.csv`, `data/output/cleaned-products.csv`, and `data/output/review-needed.csv`):
   ```bash
   npm run clean:data
   ```
3. **Load cleaned data into Supabase** (idempotent upserts):
   ```bash
   npm run import:buyers
   npm run import:products
   ```
4. **Ongoing uploads:** Admins can also upload `.xlsx`, `.xls`, or `.csv` files directly at **`/admin/import`** with auto-suggested column mapping, validation preview, and import history.

---

## 4. WhatsApp Setup (Order Alerts & Owner Self-Messaging)

Order alerts and buyer order messages use WhatsApp only (`+91 9372035310` default):

1. **Out-of-the-box (`wa.me` direct links):**
   - After placing an order, buyers see **Send Order on WhatsApp** linking directly to `+91 9372035310` with the prefilled order ID, item count, and total estimate.
   - On `/admin/orders/<id>` and new-order toast alerts, the owner has a **Send on WhatsApp** button linking to `+91 9372035310` (`or ADMIN_WHATSAPP_NUMBER` / **Owner WhatsApp Number** in `/admin/settings`) so the owner can message himself with the full order-received summary (`New order IND-XXXX received from ...`).

2. **Optional Automated Cloud API Delivery (Meta / Twilio):**
   - Go to [Meta for Developers](https://developers.facebook.com/) → **My Apps → Create App** → **Business** → add **WhatsApp**.
   - Set `WHATSAPP_PHONE_NUMBER_ID` and permanent `WHATSAPP_TOKEN` in `.env.local` / Vercel.
   - Register the Utility template `indrayani_new_order_alert` (`{{1}}`..`{{6}}`) and set `WHATSAPP_TEMPLATE_NAME=indrayani_new_order_alert`.
   - When Cloud API is configured, both the owner alert (`ADMIN_WHATSAPP_NUMBER`, default `919372035310`) and buyer confirmation WhatsApp message (suppressed when `DEMO_MODE=true`) dispatch automatically on order creation.

*(To switch to Twilio later, set `WHATSAPP_PROVIDER=twilio` plus `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_WHATSAPP_FROM`.)*

---

## 5. Deploy to Vercel (Mumbai `bom1` Region)

`vercel.json` pins Serverless Functions to Mumbai (`bom1`) to minimize latency to the database.

1. Review [docs/ENV_CHECKLIST.md](docs/ENV_CHECKLIST.md) and confirm every required production variable is ready.
2. Push your repository to a **private** GitHub repo (verify `git status` excludes `/data`, `/backups`, `.env.local`, `*.pdf`, `*.xlsx`, `*.csv`).
3. Go to [Vercel](https://vercel.com) → **Add New Project** → import the private GitHub repository.
4. Add all required environment variables from [docs/ENV_CHECKLIST.md](docs/ENV_CHECKLIST.md) in **Project Settings → Environment Variables**.
   - Set `NEXT_PUBLIC_SITE_URL` to your production domain (e.g. `https://your-domain.vercel.app`) so metadata, `robots.txt`, `sitemap.xml`, and WhatsApp order links resolve to production.
   - Ensure `DEMO_MODE` is `false` (or unset) and remove `DEMO_ALERT_WHATSAPP`.
5. Click **Deploy**, then test `/sitemap.xml`, `/robots.txt` (verify `/admin` disallowed), and **Send test WhatsApp** inside `/admin/settings`.
6. In **Supabase Dashboard → Authentication → URL Configuration**, add your production URL (`https://your-domain.vercel.app/**`) to **Redirect URLs**.

### Go-Live Checklist
- [ ] Run migrations `0001` through `0006` in Supabase SQL Editor.
- [ ] Set a strong 12+ character admin password (`npm run admin:set-password` or `/admin/settings` → Change Password).
- [ ] Set `DEMO_MODE=false` (or remove it) in Vercel and clear `DEMO_ALERT_*` vars.
- [ ] Verify owner WhatsApp number (`+91 9372035310` or custom) and distributor business details in `/admin/settings`.
- [ ] Delete any test orders before handing the portal over to buyers.

---

## 7. Verification Commands

```bash
npm run dev          # Local dev server (http://localhost:3000)
npx tsc --noEmit     # TypeScript check
npm test             # Run Vitest unit & security tests
npm run lint         # ESLint check
npm run build        # Production Next.js build
```
