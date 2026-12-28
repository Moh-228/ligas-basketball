import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { DateField } from '@/components/DateField';
import { Panel } from '@/components/Panel';
import { byRound, byStage, MatchRow, stageTitle } from '@/components/matches';
import {
  AppText,
  Button,
  Chips,
  Empty,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import { useToast } from '@/components/Toast';
import { getDivision, getLeague, listMatches, moveRound } from '@/features/api';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';

export default function Schedule() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const division = await getDivision(id);
    const [league, matches] = await Promise.all([
      getLeague(division.organization_id),
      listMatches({ division: id }),
    ]);
    return { division, league, matches };
  }, id);
  const [chosen, setChosen] = useState('all');
  const data = query.data;

  return (
    <Screen
      title={
        data
          ? `${data.division.categories.name} · ${t.competition.branches[data.division.branch]}`
          : undefined
      }
      barTitle={t.schedule.title}
      onRefresh={query.reload}
    >
      <Loaded {...query}>
        {({ division, league, matches }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          const rounds = byRound(matches);
          const stages = byStage(matches);
          const filters = [
            ...rounds.map(([round]) => ({
              value: String(round),
              label: round ? `${t.matches.round} ${round}` : t.matches.noRound,
            })),
            ...(stages.length > 0 ? [{ value: 'playoffs', label: t.schedule.playoffsOnly }] : []),
          ];
          // A choice that no longer exists shows everything.
          const filter = filters.some((item) => item.value === chosen) ? chosen : 'all';
          return (
            <>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              {canEdit ? (
                <Section>
                  {division.format === 'single_elimination' ? (
                    <>
                      <AppText muted>{t.schedule.elimination}</AppText>
                      <Button label={t.playoffs.title} onPress={() => router.push(`/playoffs/${id}`)} />
                    </>
                  ) : (
                    <Button
                      label={t.schedule.generate}
                      onPress={() => router.push(`/generate/${id}`)}
                    />
                  )}
                  <Button
                    kind="secondary"
                    label={t.schedule.add}
                    onPress={() => router.push(`/match/new?division=${id}`)}
                  />
                </Section>
              ) : null}
              {matches.length === 0 ? <Empty message={t.schedule.empty} /> : null}
              {filters.length > 1 ? (
                <Chips
                  label={t.schedule.filter}
                  value={filter}
                  onChange={setChosen}
                  options={[{ value: 'all', label: t.schedule.allRounds }, ...filters]}
                />
              ) : null}
              {rounds
                .filter(([round]) => filter === 'all' || filter === String(round))
                .map(([round, items]) => (
                <Section
                  key={round ?? 'none'}
                  title={round ? `${t.matches.round} ${round}` : t.matches.noRound}
                >
                  {items.map((match) => (
                    <MatchRow key={match.match_id} match={match} />
                  ))}
                  {canEdit && round && items.some((m) => m.status === 'scheduled') ? (
                    <MoveRound division={id} round={round} onMoved={query.reload} />
                  ) : null}
                </Section>
              ))}
              {(filter === 'all' || filter === 'playoffs' ? stages : []).map((items) => (
                <Section key={items[0]!.match_id} title={stageTitle(items[0]!)}>
                  {items.map((match) => (
                    <MatchRow key={match.match_id} match={match} />
                  ))}
                </Section>
              ))}
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}

function MoveRound({
  division,
  round,
  onMoved,
}: {
  division: string;
  round: number;
  onMoved: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const { run, busy, error } = useAction();
  const toast = useToast();
  const label = `${t.schedule.move} ${round}`;

  return (
    <>
      <Button kind="secondary" label={label} onPress={() => setOpen(true)} />
      <Panel visible={open} title={label} onClose={() => setOpen(false)}>
      <DateField label={t.schedule.moveTo} mode="date" value={date} onChange={setDate} />
      <AppText variant="caption" muted>
        {t.schedule.moveHelp}
      </AppText>
      <Notice kind="error" message={error} />
      {date ? (
        <Button
          label={label}
          busy={busy}
          onPress={() =>
            void run(async () => {
              await moveRound(division, round, date);
              toast(t.common.saved);
              setOpen(false);
              await onMoved();
            })
          }
        />
      ) : null}
      <Button kind="secondary" label={t.common.cancel} onPress={() => setOpen(false)} />
      </Panel>
    </>
  );
}
