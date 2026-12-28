-- M2.1 prerequisite B3: promote exactly one known account to admin (one-off).
-- Targeted by UUID, not email, so no personal address lands in this public repo.
-- There is no UI path to 'admin': browser clients cannot write profiles.role (see m0 grants).
do $$
declare n int;
begin
  update public.profiles
     set role = 'admin'
   where id = 'e3bc08ce-56f0-4f6f-854e-9bb02da4510e'
     and role = 'customer';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'expected to promote exactly 1 row, got %', n;
  end if;
end $$;
