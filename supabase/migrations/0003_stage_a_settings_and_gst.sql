-- Stage A: Distributor wholesale settings fields & order GST estimate columns

alter table public.app_settings
  add column if not exists shop_whatsapp text,
  add column if not exists dispatch_cutoff text,
  add column if not exists delivery_areas text,
  add column if not exists return_policy_text text;

alter table public.orders
  add column if not exists subtotal_estimate numeric(12,2),
  add column if not exists gst_estimate numeric(12,2);
