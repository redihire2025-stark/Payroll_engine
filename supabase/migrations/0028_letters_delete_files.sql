-- Admin and HR can remove a letter's PDF when they remove the letter.
drop policy if exists employee_letters_bucket_delete on storage.objects;
create policy employee_letters_bucket_delete on storage.objects for delete to authenticated
  using (bucket_id = 'employee-letters' and auth_admin_like(((storage.foldername(name))[1])::uuid));

-- Removing a file also needs to see it first.
drop policy if exists employee_letters_bucket_read_admin on storage.objects;
create policy employee_letters_bucket_read_admin on storage.objects for select to authenticated
  using (bucket_id = 'employee-letters' and auth_admin_like(((storage.foldername(name))[1])::uuid));
