-- M1.1 Step 3a: public 'barber-photos' bucket; only the owning shop writes under '<barber_id>/...'.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('barber-photos', 'barber-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- No broad SELECT policy: files in a public bucket are already served by URL, and a
-- SELECT policy would also let anyone LIST every object (Supabase advisor warns on that).
-- The owner policy below covers the reads the uploader itself needs.
create policy "barber_photos_write_own" on storage.objects for all to authenticated
  using (
    bucket_id = 'barber-photos'
    and exists (select 1 from public.barbers b
                where b.shop_id = auth.uid() and b.id::text = split_part(storage.objects.name, '/', 1))
  ) with check (
    bucket_id = 'barber-photos'
    and exists (select 1 from public.barbers b
                where b.shop_id = auth.uid() and b.id::text = split_part(storage.objects.name, '/', 1))
  );
