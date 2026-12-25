import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Reorder } from '@/components/Reorder';
import { StandingsTable } from '@/components/StandingsTable';
import { AppText, Button, Empty, Loaded, Notice, Screen, Section } from '@/components/ui';
import {
  clearTieOrder,
  getDivision,
  getLeague,
  getStandings,
  setTiebreakers,
  setTieOrder,
} from '@/features/api';
import type { StandingRow, Standings, Tiebreaker } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';

const s = t.standings;

/** Rows of one group (or of the whole division), in table order. */
const byGroup = (rows: StandingRow[]) =>
  [...new Set(rows.map((row) => row.group_name))].map((group) => ({
    group,
    rows: rows.filter((row) => row.group_name === group),
  }));

export default function StandingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const [division, standings] = await Promise.all([getDivision(id), getStandings(id)]);
    const league = await getLeague(division.organization_id);
    return { division, league, standings };
  }, id);
  const { run, busy, error } = useAction();
  const save = (action: () => Promise<void>) =>
    run(async () => {
      try {
        await action();
      } finally {
        // Also after a failure: the table may have changed under us.
        await query.reload();
      }
    });

  return (
    <Screen>
      <Loaded {...query}>
        {({ division, league, standings }) => (
          <>
            <AppText variant="title">
              {`${division.categories.name} · ${t.competition.branches[division.branch]}`}
            </AppText>
            {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
            <Notice kind="error" message={error} />
            <Tables standings={standings} division={id} busy={busy} save={save} />
          </>
        )}
      </Loaded>
    </Screen>
  );
}

function Tables({
  standings,
  division,
  busy,
  save,
}: {
  standings: Standings;
  division: string;
  busy: boolean;
  save: (action: () => Promise<void>) => Promise<boolean>;
}) {
  const { rows, format, can_edit: canEdit } = standings;
  if (format === 'single_elimination') return <Empty message={s.elimination} />;
  return (
    <>
      {standings.ungrouped_teams > 0 ? (
        <Notice kind="warning" message={s.ungrouped(standings.ungrouped_teams)} />
      ) : null}
      {standings.excluded_matches > 0 ? (
        <Notice kind="warning" message={s.excluded(standings.excluded_matches)} />
      ) : null}
      {rows.length === 0 ? (
        <Empty message={format === 'groups_playoffs' ? s.noGroups : s.empty} />
      ) : null}
      {byGroup(rows).map(({ group, rows: own }) => (
        <Section key={group ?? ''} title={group ? s.group(group) : undefined}>
          <StandingsTable rows={own} modality={standings.modality} />
          {canEdit ? <Ties rows={own} division={division} busy={busy} save={save} /> : null}
        </Section>
      ))}
      {canEdit ? (
        <Section title={s.criteriaTitle}>
          <Reorder
            busy={busy}
            items={standings.tiebreakers.map((key) => ({ key, label: s.criteria[key] }))}
            onChange={(keys) => void save(() => setTiebreakers(division, keys as Tiebreaker[]))}
          />
          <AppText variant="caption" muted>
            {s.criteriaHelp}
          </AppText>
        </Section>
      ) : null}
    </>
  );
}

/** What the organizer can do about the ties of one table. */
function Ties({
  rows,
  division,
  busy,
  save,
}: {
  rows: StandingRow[];
  division: string;
  busy: boolean;
  save: (action: () => Promise<void>) => Promise<boolean>;
}) {
  const tied = [...new Set(rows.filter((row) => row.tied).map((row) => row.position))];
  // A decided block has consecutive places; one button for its first one.
  const decided = rows.filter(
    (row, index) => row.tiebreaker === 'manual' && rows[index - 1]?.tiebreaker !== 'manual',
  );
  return (
    <>
      {tied.map((position) => (
        <Decide
          key={position}
          position={position}
          teams={rows.filter((row) => row.tied && row.position === position)}
          busy={busy}
          onSave={(teams) => save(() => setTieOrder(division, teams))}
        />
      ))}
      {decided.map((row) => (
        <Button
          key={row.team_id}
          kind="secondary"
          label={s.undo(row.position)}
          busy={busy}
          onPress={() => void save(() => clearTieOrder(division, row.team_id))}
        />
      ))}
    </>
  );
}

function Decide({
  position,
  teams,
  busy,
  onSave,
}: {
  position: number;
  teams: StandingRow[];
  busy: boolean;
  onSave: (teams: string[]) => Promise<boolean>;
}) {
  const [order, setOrder] = useState<string[]>();
  if (!order) {
    return (
      <Button
        kind="secondary"
        label={s.decide(position)}
        onPress={() => setOrder(teams.map((team) => team.team_id))}
      />
    );
  }
  return (
    <Section>
      <AppText>{s.decideHelp}</AppText>
      <Reorder
        busy={busy}
        items={order.map((key) => ({
          key,
          label: teams.find((team) => team.team_id === key)?.name ?? '',
        }))}
        onChange={setOrder}
      />
      <Button
        label={s.saveOrder}
        busy={busy}
        onPress={() => void onSave(order).then((ok) => ok && setOrder(undefined))}
      />
      <Button kind="secondary" label={t.common.cancel} onPress={() => setOrder(undefined)} />
    </Section>
  );
}
