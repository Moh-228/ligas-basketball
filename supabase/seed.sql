-- Sample data: two leagues. All names are invented.
--   League A (norte): 5x5, active subscription.  League B (sur): 3x3, trial.
-- The same scorer works in both; League A also has a revoked scorer.

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
  email, now()
from (values
  ('00000000-0000-0000-0000-0000000000a1', 'organizer.a@example.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'organizer.b@example.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'scorer@example.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'revoked.scorer@example.test'),
  ('00000000-0000-0000-0000-0000000000f1', 'platform.admin@example.test')
) as u (id, email);

update public.profiles set approved_at = now();

insert into public.platform_admins values ('00000000-0000-0000-0000-0000000000f1');

insert into public.organizations (id, name, slug) values
  ('a0000000-0000-0000-0000-000000000000', 'Liga del Norte', 'liga-norte'),
  ('b0000000-0000-0000-0000-000000000000', 'Liga del Sur', 'liga-sur');

insert into public.subscriptions (organization_id, status, trial_ends_at, current_period_end) values
  ('a0000000-0000-0000-0000-000000000000', 'active', null, now() + interval '1 year'),
  ('b0000000-0000-0000-0000-000000000000', 'trial', now() + interval '30 days', null);

insert into public.memberships (organization_id, user_id, role, status) values
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'organizer', 'active'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'organizer', 'active'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000c1', 'scorer', 'active'),
  ('b0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000c1', 'scorer', 'active'),
  ('a0000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000c2', 'scorer', 'revoked');

-- Builds one league: a division with 4 teams of 5 players, matches and results.
-- Temporary: it disappears when the session ends.
create function pg_temp.seed_league(p text, p_modality public.modality) returns void
language plpgsql as $$
declare
  org uuid := (p || '0000000-0000-0000-0000-000000000000')::uuid;
  comp uuid := (p || '1000000-0000-0000-0000-000000000000')::uuid;
  cat uuid := (p || '2000000-0000-0000-0000-000000000000')::uuid;
  div uuid := (p || '3000000-0000-0000-0000-000000000000')::uuid;
  venue uuid := (p || '4000000-0000-0000-0000-000000000000')::uuid;
  grp uuid := (p || '5000000-0000-0000-0000-000000000000')::uuid;
  tpl uuid := (p || '8000000-0000-0000-0000-000000000000')::uuid;
  ver uuid := (p || '9000000-0000-0000-0000-000000000000')::uuid;
  rd uuid := (p || '9100000-0000-0000-0000-000000000000')::uuid;
  scorer uuid := '00000000-0000-0000-0000-0000000000c1';
  team uuid[];
  match_done uuid := (p || '7000000-0000-0000-0000-000000000001')::uuid;
  match_next uuid := (p || '7000000-0000-0000-0000-000000000002')::uuid;
  match_free uuid := (p || '7000000-0000-0000-0000-000000000003')::uuid;
  t int;
  n int;
  player uuid;
begin
  insert into public.competitions (id, organization_id, name, kind, modality) values
    (comp, org, case when p_modality = '5x5' then 'Temporada 2027' else 'Copa 3x3' end,
     case when p_modality = '5x5' then 'league' else 'tournament' end::public.competition_kind,
     p_modality);
  insert into public.categories (id, organization_id, name) values (cat, org, 'Libre');
  insert into public.divisions (id, organization_id, competition_id, category_id, branch, format)
    values (div, org, comp, cat, 'men', 'groups_playoffs');
  insert into public.venues (id, organization_id, name) values (venue, org, 'Gimnasio Municipal');
  insert into public.groups (id, organization_id, division_id, name) values (grp, org, div, 'A');

  for t in 1..4 loop
    team[t] := (p || '6000000-0000-0000-0000-00000000000' || t)::uuid;
    insert into public.teams (id, organization_id, division_id, name)
      values (team[t], org, div, 'Equipo ' || t);
    insert into public.group_teams values (org, div, grp, team[t]);
    for n in 1..5 loop
      player := (p || '6100000-0000-0000-0000-000000000' || t || lpad(n::text, 2, '0'))::uuid;
      insert into public.players (id, organization_id, first_name, last_name)
        values (player, org, 'Jugador ' || n, 'Prueba ' || t);
      insert into public.roster_entries
        (organization_id, division_id, team_id, player_id, jersey_number)
        values (org, div, team[t], player, (n + 3)::text);
    end loop;
  end loop;

  insert into public.matches (id, organization_id, division_id, group_id, home_team_id,
      away_team_id, venue_id, scheduled_at, scorer_user_id) values
    (match_done, org, div, grp, team[1], team[2], venue, now() - interval '7 days', scorer),
    (match_next, org, div, grp, team[3], team[4], venue, now() + interval '1 day', scorer),
    (match_free, org, div, grp, team[1], team[3], venue, now() + interval '8 days', null);

  -- Full breakdown for team 1; team 2 comes from a sheet with total points only.
  insert into public.match_player_stats
    (organization_id, match_id, team_id, player_id, made_1, made_2, made_3, fouls)
  select org, match_done, team_id, player_id, 2, 3,
    case when p_modality = '5x5' then 1 else 0 end, 2
  from public.roster_entries where team_id = team[1];
  insert into public.match_player_stats
    (organization_id, match_id, team_id, player_id, points)
  select org, match_done, team_id, player_id, 6
  from public.roster_entries where team_id = team[2];

  update public.matches set status = 'finished', capture_method = 'manual',
    home_score = (select sum(points) from public.match_player_stats
      where match_id = match_done and team_id = team[1]),
    away_score = 30
  where id = match_done;
  -- A correction on the finished match, so the audit log has an entry.
  update public.matches set score_note = 'Marcador verificado' where id = match_done;

  insert into public.match_events (organization_id, match_id, kind, team_id, player_id,
      points, period, created_by)
  select org, match_done, 'score', team_id, player_id, 2, 1, scorer
  from public.roster_entries where team_id = team[1] order by jersey_number limit 1;

  insert into public.match_captures (match_id, organization_id, user_id, device_id)
    values (match_done, org, scorer, (p || '9200000-0000-0000-0000-000000000000')::uuid);
  insert into public.match_attendance (organization_id, match_id, team_id, player_id)
    select org, match_done, team_id, player_id from public.roster_entries
    where team_id in (team[1], team[2]);

  -- Standings are computed by the database. This decision is already outdated; it
  -- only gives the isolation tests a row in each league.
  insert into public.standing_decisions (organization_id, division_id, team_ids, snapshot)
    values (org, div, array[team[3], team[4]], '[]');
  insert into public.playoff_series (organization_id, division_id, round, position,
      home_seed, away_seed) values (org, div, 1, 1, 1, 2);
  insert into public.playoff_brackets (division_id, organization_id, method, seeds, size)
    values (div, org, 'manual', array[team[1], team[2]], 2);
  insert into public.invitations (organization_id, email, code_hash, expires_at)
    values (org, 'invited.' || p || '@example.test', 'seed-hash-' || p, now() + interval '7 days');

  insert into public.sheet_templates (id, organization_id, name) values (tpl, org, 'Hoja propia');
  insert into public.sheet_template_versions
    (id, organization_id, template_id, version, reference_image_path, fields, marks)
    values (ver, org, tpl, 1, org || '/templates/reference.jpg', '{}', '{}');
  insert into public.sheet_reads
    (id, organization_id, match_id, template_version_id, photo_paths, created_by)
    values (rd, org, match_done, ver, array[org || '/sheets/1.jpg'], scorer);
  insert into public.sheet_read_corrections
    (organization_id, sheet_read_id, field_path, read_value, corrected_value)
    values (org, rd, 'players.0.fouls', '1', '2');
end $$;

select pg_temp.seed_league('a', '5x5');
select pg_temp.seed_league('b', '3x3');
