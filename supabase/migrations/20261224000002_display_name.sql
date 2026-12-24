-- New users get a readable default name, so an organizer can tell scorers apart.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
    values (new.id, coalesce(split_part(new.email, '@', 1), '')) on conflict do nothing;
  return new;
end $$;
