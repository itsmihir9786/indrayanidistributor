# Production Environment Variable Checklist

Set these variables in **Vercel Project Settings → Environment Variables** (or `.env.local` locally).
**Never commit real values or `.env.local` to git.**

## 1. Database & Storage (Supabase)

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Public (`NEXT_PUBLIC_*`) | Supabase project HTTPS URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public (`NEXT_PUBLIC_*`) | Supabase anon/publishable key for Admin Auth UI & Supabase Realtime |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | **Server-only** | Privileged key for server routes, RPCs, and `product-images` uploads |
| `SUPABASE_URL` | Optional | **Server-only** | Optional alias used by CLI scripts if `NEXT_PUBLIC_SUPABASE_URL` is absent |
| `SUPABASE_SECRET_KEY` | Optional | **Server-only** | Optional alias for `SUPABASE_SERVICE_ROLE_KEY` |
| `SUPABASE_JWKS_URL` | Optional | **Server-only** | Optional JWKS endpoint override for Supabase token verification |

## 2. Auth & Session

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `BUYER_SESSION_SECRET` | Yes | **Server-only** | Random 32+ char hex secret (`openssl rand -hex 32`) for HMAC-SHA256 signing of the 12-hour `httpOnly` buyer session cookie |
| `ADMIN_EMAIL` | Yes | **Server-only** | Admin Supabase Auth login email |
| `ADMIN_INITIAL_PASSWORD` | Setup only | **Server-only** | Used only when running `npm run setup:admin` locally; leave unset in Vercel production |

## 3. Site URL

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SITE_URL` | Yes (Prod) | Public (`NEXT_PUBLIC_*`) | Canonical production domain (e.g. `https://your-domain.vercel.app`) for metadata, `robots.txt`, `sitemap.xml`, and `/admin/orders/<id>` links in WhatsApp alerts |
| `VERCEL_URL` | Auto (Vercel) | Server-only / System | Automatically injected by Vercel as a fallback if `NEXT_PUBLIC_SITE_URL` is unset |

## 4. WhatsApp Alerts (Owner & Buyer)

*(Email/SMTP notifications are removed. Notifications run via WhatsApp Cloud API when configured, with direct `wa.me` links to `+91 9372035310` always active.)*

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `ADMIN_WHATSAPP_NUMBER` | Optional | **Server-only** | Owner alert WhatsApp number with country code (defaults to `919372035310` if blank) |
| `WHATSAPP_PROVIDER` | Optional | **Server-only** | `meta` (default) or `twilio` |
| `WHATSAPP_TOKEN` | If Meta Cloud API | **Server-only** | Meta WhatsApp Cloud API permanent access token (for automatic Cloud API delivery) |
| `WHATSAPP_PHONE_NUMBER_ID` | If Meta Cloud API | **Server-only** | Meta WhatsApp Business Phone Number ID |
| `WHATSAPP_TEMPLATE_NAME` | If Meta Cloud API | **Server-only** | Approved Meta fallback template name (default `indrayani_new_order_alert`) |
| `TWILIO_ACCOUNT_SID` | If Twilio | **Server-only** | Twilio Account SID (when `WHATSAPP_PROVIDER=twilio`) |
| `TWILIO_AUTH_TOKEN` | If Twilio | **Server-only** | Twilio Auth Token (when `WHATSAPP_PROVIDER=twilio`) |
| `TWILIO_WHATSAPP_FROM` | If Twilio | **Server-only** | Twilio WhatsApp sender (`whatsapp:+...`) |

## 5. Demo Mode (Keep OFF in Production)

| Variable | Required | Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `DEMO_MODE` | **Set `false` / unset in Prod** | **Server-only** | When `true`, routes all alerts only to demo contact and suppresses outbound buyer confirmations |
| `DEMO_ALERT_WHATSAPP` | Optional if `DEMO_MODE=true` | **Server-only** | Demo recipient WhatsApp number (defaults to `919372035310` if blank) |

## Client-Code Audit Confirmation
- Only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_SITE_URL` are readable in client components (`src/lib/public-env.ts` and `src/lib/supabase/browser.ts`).
- `getServerEnv()` throws immediately if imported/called in a browser context (`typeof window !== 'undefined'`), and the automated bundle test (`src/lib/security/__tests__/privacy-and-bundle.test.ts`) fails if any server-only variable or internal value appears in `.next/static/`.
