# Production Environment Variable Checklist

Set these variables in **Vercel Project Settings → Environment Variables** (or `.env.local` locally).
**Never commit real values, passwords, phone numbers, or `.env*` files to git.**

## 1. Database & Storage (Supabase)

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public (`NEXT_PUBLIC_*`) | Supabase project HTTPS URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public (`NEXT_PUBLIC_*`) | Supabase anon/publishable key for Admin Auth & Realtime |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | **Server-only** | Privileged key for server routes, RPCs, and `product-images` storage uploads |
| `SUPABASE_URL` | Optional | **Server-only** | Optional alias used by CLI scripts if `NEXT_PUBLIC_SUPABASE_URL` is absent |
| `SUPABASE_SECRET_KEY` | Optional | **Server-only** | Optional alias for `SUPABASE_SERVICE_ROLE_KEY` |
| `SUPABASE_JWKS_URL` | Optional | **Server-only** | Optional JWKS endpoint override for Supabase token verification |

## 2. Auth & Session

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `BUYER_SESSION_SECRET` | Yes | **Server-only** | Random 32+ char hex secret (`openssl rand -hex 32`) for HMAC-SHA256 signing of the 12-hour `httpOnly` buyer session cookie |
| `ADMIN_SESSION_SECRET` | Recommended | **Server-only** | Dedicated 32+ char hex secret for signing the `httpOnly` admin session cookie (falls back to `BUYER_SESSION_SECRET` if omitted) |
| `BUYER_SHARED_PASSWORD` | Yes | **Server-only** | Shared access password required on the Buyer sign-in tab after selecting a registered shop (sign-in is disabled if unset) |
| `ADMIN_LOGIN_PASSWORD` | Yes | **Server-only** | Password required on the **Sign in as admin** tab (12+ characters recommended; sign-in is disabled if unset) |

## 3. Site URL

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SITE_URL` | Yes (Prod) | Public (`NEXT_PUBLIC_*`) | Canonical production URL (`https://www.indrayanidistributors.com`) for metadata, `robots.txt`, `sitemap.xml`, and `/admin/orders/<id>` links |
| `VERCEL_URL` | Auto (Vercel) | Server-only / System | Automatically injected by Vercel if `NEXT_PUBLIC_SITE_URL` is unset |

## 4. WhatsApp Cloud API & Owner Alert (Live Mode Only)

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `OWNER_WHATSAPP_NUMBER` | Yes (Prod) | **Server-only** | Owner WhatsApp mobile number with country code (`91...`) that receives every order, callback, and registration alert (and **Send test WhatsApp**) |
| `WHATSAPP_TOKEN` | If Cloud API | **Server-only** | Meta WhatsApp Cloud API permanent System User access token |
| `WHATSAPP_PHONE_NUMBER_ID` | If Cloud API | **Server-only** | Meta WhatsApp Business Phone Number ID |
| `WHATSAPP_TEMPLATE_OWNER` | Optional | Non-secret | Approved Meta template name for owner alerts (defaults to `order_received_owner`) |
| `WHATSAPP_TEMPLATE_BUYER` | Optional | Non-secret | Approved Meta template name for buyer confirmations (defaults to `order_placed_buyer`) |

## Client-Code Audit Confirmation
- Only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_SITE_URL` are readable in client components (`src/lib/public-env.ts` and `src/lib/supabase/browser.ts`).
- `getServerEnv()` throws immediately if imported or called in a browser context (`typeof window !== 'undefined'`), and `src/lib/security/__tests__/privacy-and-bundle.test.ts` fails if any server-only variable name, secret value from `.env.local`, or `.map` source map appears inside `.next/static/chunks/`.
