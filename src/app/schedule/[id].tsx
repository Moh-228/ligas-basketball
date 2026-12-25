import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { DateField } from '@/components/DateField';
import { MatchRow } from '@/components/matches';
import { AppText, Button, Empty, Loaded, Notice, Screen, Section } from '@/components/ui';
import { getDivision, getLeague, listMatches, moveRound } from '@/features/api';
import { roundsLeft } from '@/features/playoffs';
import type { Match } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';

function byRound(matches: Match[]) {
  const rounds = new Map<number | null, Match[]>();
  for (const match of matches.filter((m) => !m.series_id)) {
    rounds.set(match.round, [...(rounds.get(match.round) ?? []), match]);
  }
  // Matches without a round go last.
  return [...rounds].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity));
}

/** Playoff matches by stage, first round first and the third place before the final. */
function byStage(matches: Match[]) {
  const order = (m: Match) => m.series_round! * 2 - (m.third_place ? 1 : 0);
  const stages = new Map<number, Match[]>();
  for (const match of matches.filter((m) => m.series_id)) {
    stages.set(order(match), [...(stages.get(order(match)) ?? []), match]);
  }
  return [...stages].sort(([a], [b]) => a - b).map(([, items]) => items);
}

const stageTitle = (match: Match) =>
  match.third_place
    ? t.playoffs.thirdPlace
    : t.playoffs.stages[roundsLeft(match.series_round!, match.series_rounds!)]!;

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

  return (
    <Screen>
      <Loaded {...query}>
        {({ division, league, matches }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          return (
            <>
              <AppText variant="title">
                {`${division.categories.name} · ${t.competition.branches[division.branch]}`}
              </AppText>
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
              {byRound(matches).map(([round, items]) => (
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
              {byStage(matches).map((items) => (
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
  const label = `${t.schedule.move} ${round}`;

  if (!open) return <Button kind="secondary" label={label} onPress={() => setOpen(true)} />;
  return (
    <Section>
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
              setOpen(false);
              await onMoved();
            })
          }
        />
      ) : null}
      <Button kind="secondary" label={t.common.cancel} onPress={() => setOpen(false)} />
    </Section>
  );
}
