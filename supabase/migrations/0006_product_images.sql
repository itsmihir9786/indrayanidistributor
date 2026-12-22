-- =============================================================================
-- 0006_product_images.sql
-- Product Image Management: columns on public.products + public Supabase Storage
-- bucket "product-images" (public read, admin-only write).
-- =============================================================================

alter table public.products
  add column if not exists image_url text,
  add column if not exists image_thumb_url text,
  add column if not exists image_source text check (image_source in ('manual', 'bulk', 'pdf-auto', 'pdf-reviewed')),
  add column if not exists image_updated_at timestamptz;

create index if not exists idx_products_has_image
  on public.products (active)
  where image_url is not null;

-- Create public bucket "product-images" (max 8 MB raw file rule enforced by API;
-- stored assets are WebP under 900px / 200px)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  8388608,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 8388608,
  allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png'];

drop policy if exists public_read_product_images on storage.objects;
create policy public_read_product_images on storage.objects
  for select to public
  using (bucket_id = 'product-images');

drop policy if exists admin_insert_product_images on storage.objects;
create policy admin_insert_product_images on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists admin_update_product_images on storage.objects;
create policy admin_update_product_images on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists admin_delete_product_images on storage.objects;
create policy admin_delete_product_images on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
