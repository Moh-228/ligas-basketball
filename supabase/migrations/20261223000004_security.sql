-- Row level security. Supabase grants everything to anon/authenticated by default,
-- so start from nothing and grant only what is needed.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Permission helpers (not exposed by the API).

create function private.is_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships
    where organization_id = org and user_id = auth.uid() and status = 'active')
$$;

create function private.is_organizer(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships
    where organization_id = org and user_id = auth.uid()
      and role = 'organizer' and status = 'active')
$$;

create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

-- Dates are evaluated here, so an overdue league turns read-only without a scheduled job.
create function private.org_is_writable(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case status
      when 'trial' then now() < trial_ends_at
      when 'active' then current_period_end is null
        or now() < current_period_end + interval '7 days'
      when 'grace' then now() < grace_ends_at
      when 'cancelled' then now() < current_period_end
      else false
    end
    from public.subscriptions where organization_id = org), false)
$$;

create function private.can_manage(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_organizer(org) and private.org_is_writable(org)
$$;

-- Organizer: any match. Scorer: only an assigned match that is not closed.
create function private.can_capture(org uuid, match uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.org_is_writable(org) and (
    private.is_organizer(org)
    or (private.is_member(org) and exists (select 1 from public.matches
      where id = match and organization_id = org and scorer_user_id = auth.uid()
        and status in ('scheduled', 'in_progress'))))
$$;

revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function
  private.is_member(uuid), private.is_organizer(uuid), private.is_platform_admin(),
  private.org_is_writable(uuid), private.can_manage(uuid), private.can_capture(uuid, uuid)
  to authenticated;

-- A row can never move to another league.
create function private.keep_organization() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'organization_id cannot change' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  -- RLS on every table; immutable organization_id wherever it exists.
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  for t in select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'organization_id' loop
    execute format('create trigger keep_organization before update on public.%I
      for each row execute function private.keep_organization()', t);
  end loop;

  -- League data: members read, the organizer writes while the subscription allows it.
  foreach t in array array['competitions', 'categories', 'divisions', 'teams', 'players',
    'roster_entries', 'venues', 'groups', 'group_teams', 'matches', 'sheet_templates',
    'sheet_template_versions'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy member_read on public.%I for select to authenticated
      using (private.is_member(organization_id))', t);
    execute format('create policy organizer_insert on public.%I for insert to authenticated
      with check (private.can_manage(organization_id))', t);
    execute format('create policy organizer_update on public.%I for update to authenticated
      using (private.can_manage(organization_id))
      with check (private.can_manage(organization_id))', t);
    execute format('create policy organizer_delete on public.%I for delete to authenticated
      using (private.can_manage(organization_id))', t);
  end loop;

  -- Computed by the backend: read only.
  foreach t in array array['standings', 'playoff_series'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy member_read on public.%I for select to authenticated
      using (private.is_member(organization_id))', t);
  end loop;
end $$;

-- Profiles
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy read_own_or_members on public.profiles for select to authenticated
  using (id = auth.uid() or exists (select 1 from public.memberships m
    where m.user_id = profiles.id and private.is_organizer(m.organization_id)));
create policy update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- platform_admins: no client access at all.

-- Leagues are created by a backend function (phase 2).
grant select on public.organizations to authenticated;
grant update (name, slug, timezone) on public.organizations to authenticated;
create policy read_member on public.organizations for select to authenticated
  using (private.is_member(id) or private.is_platform_admin());
create policy organizer_update on public.organizations for update to authenticated
  using (private.can_manage(id)) with check (private.can_manage(id));

-- Memberships: created when an invitation is accepted (backend, phase 2).
-- Revoking a scorer works even if the subscription expired.
grant select on public.memberships to authenticated;
grant update (status) on public.memberships to authenticated;
create policy read_own_or_organizer on public.memberships for select to authenticated
  using (user_id = auth.uid() or private.is_organizer(organization_id));
create policy organizer_revokes on public.memberships for update to authenticated
  using (role = 'scorer' and private.is_organizer(organization_id))
  with check (role = 'scorer' and private.is_organizer(organization_id));

grant select, insert, delete on public.invitations to authenticated;
create policy organizer_read on public.invitations for select to authenticated
  using (private.is_organizer(organization_id));
create policy organizer_insert on public.invitations for insert to authenticated
  with check (private.can_manage(organization_id) and accepted_by is null);
create policy organizer_delete on public.invitations for delete to authenticated
  using (private.is_organizer(organization_id));

-- Subscriptions are activated by a platform admin in the first version.
grant select, insert, update on public.subscriptions to authenticated;
create policy read_organizer_or_admin on public.subscriptions for select to authenticated
  using (private.is_organizer(organization_id) or private.is_platform_admin());
create policy admin_insert on public.subscriptions for insert to authenticated
  with check (private.is_platform_admin());
create policy admin_update on public.subscriptions for update to authenticated
  using (private.is_platform_admin()) with check (private.is_platform_admin());

grant select on public.subscription_events, public.audit_log to authenticated;
create policy read_organizer_or_admin on public.subscription_events for select to authenticated
  using (private.is_organizer(organization_id) or private.is_platform_admin());
create policy organizer_read on public.audit_log for select to authenticated
  using (private.is_organizer(organization_id));

-- Digital sheet events are append-only.
grant select, insert on public.match_events to authenticated;
create policy member_read on public.match_events for select to authenticated
  using (private.is_member(organization_id));
create policy capture_insert on public.match_events for insert to authenticated
  with check (private.can_capture(organization_id, match_id) and created_by = auth.uid());

grant select, insert, update, delete on public.match_player_stats to authenticated;
create policy member_read on public.match_player_stats for select to authenticated
  using (private.is_member(organization_id));
create policy capture_insert on public.match_player_stats for insert to authenticated
  with check (private.can_capture(organization_id, match_id));
create policy capture_update on public.match_player_stats for update to authenticated
  using (private.can_capture(organization_id, match_id))
  with check (private.can_capture(organization_id, match_id));
create policy organizer_delete on public.match_player_stats for delete to authenticated
  using (private.can_manage(organization_id));

-- Photo reads are written by the Edge Function (phase 6).
grant select on public.sheet_reads, public.sheet_read_corrections to authenticated;
create policy own_or_organizer on public.sheet_reads for select to authenticated
  using (private.is_organizer(organization_id)
    or (private.is_member(organization_id) and created_by = auth.uid()));
create policy visible_with_read on public.sheet_read_corrections for select to authenticated
  using (exists (select 1 from public.sheet_reads r where r.id = sheet_read_id));
