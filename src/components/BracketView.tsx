// The bracket, one round under another: a wide tree does not fit a phone.
import { router } from 'expo-router';
import { Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MatchCard } from '@/components/matches';
import { useConfirmable } from '@/components/Confirmable';
import {
  AppText,
  Button,
  Card,
  Chips,
  ConfirmButton,
  Field,
  ListRow,
  Notice,
  Section,
} from '@/components/ui';
import { decideSeries } from '@/features/api';
import { roundsLeft } from '@/features/playoffs';
import type { Playoffs, PlayoffSeries } from '@/features/types';
import { t } from '@/i18n/es';
import { formatDay } from '@/lib/validation';
import { radius, size, space } from '@/theme';
import { useColors } from '@/theme/context';

const p = t.playoffs;

export const seeded = (seed: number | null, name: string | null) =>
  name ? `${seed}. ${name}` : p.pendingWinner;

const winnerName = (series: PlayoffSeries) =>
  series.winner_team_id === null
    ? null
    : series.winner_team_id === series.home_team_id
      ? series.home_name
      : series.away_name;

type Reload = () => Promise<void>;

export function BracketView({
  bracket,
  reload,
  onMatch,
}: {
  bracket: NonNullable<Playoffs['bracket']>;
  /** Absent in the public view, where nothing changes. */
  reload?: Reload;
  /** What a match opens in the public view. */
  onMatch?: (match: string) => void;
}) {
  const colors = useColors();
  const [chosen, setChosen] = useState('all');
  const rounds = Math.log2(bracket.size);
  const roundNumbers = Array.from({ length: rounds }, (_, index) => index + 1);
  // The third place is played along with the final.
  const shown = (round: number) => chosen === 'all' || chosen === String(round);
  // A seed that is in no first-round series has a bye.
  const playing = new Set(
    bracket.series.filter((s) => s.round === 1).flatMap((s) => [s.home_seed, s.away_seed]),
  );
  const byes =
    bracket.seeds.length < bracket.size
      ? bracket.seeds.filter((team) => !playing.has(team.seed))
      : [];

  const final = bracket.series.find((s) => s.round === rounds && !s.is_third_place);
  const third = bracket.series.find((s) => s.is_third_place);
  const champion = final ? winnerName(final) : null;
  const thirdWinner = third ? winnerName(third) : null;

  return (
    <>
      {champion ? (
        <View style={[styles.champion, { backgroundColor: colors.accent }]}>
          <Trophy size={size.icon} color={colors.onAccent} />
          <View style={styles.flex}>
            <AppText variant="heading" style={{ color: colors.onAccent }}>
              {p.champion(champion)}
            </AppText>
            {thirdWinner ? (
              <AppText style={{ color: colors.onAccent }}>{p.third_winner(thirdWinner)}</AppText>
            ) : null}
          </View>
        </View>
      ) : null}
      {rounds > 1 ? (
        <Chips
          label={p.filter}
          value={chosen}
          onChange={setChosen}
          options={[
            { value: 'all', label: p.all },
            ...roundNumbers.map((round) => ({
              value: String(round),
              label: p.stages[roundsLeft(round, rounds)]!,
            })),
          ]}
        />
      ) : null}
      {roundNumbers.filter(shown).map((round) => (
        <Section key={round} title={p.stages[roundsLeft(round, rounds)]}>
          {round === 1
            ? byes.map((team) => (
                <ListRow key={team.team_id} title={seeded(team.seed, team.name)} subtitle={p.bye} />
              ))
            : null}
          {bracket.series
            .filter((s) => s.round === round && !s.is_third_place)
            .map((series) => (
              <Series
                key={series.id}
                series={series}
                length={bracket.series_length}
                reload={reload}
                onMatch={onMatch}
              />
            ))}
        </Section>
      ))}
      {bracket.series
        .filter((s) => s.is_third_place && shown(rounds))
        .map((series) => (
          <Section key={series.id} title={p.thirdPlace}>
            <Series
              series={series}
              length={bracket.series_length}
              reload={reload}
              onMatch={onMatch}
            />
          </Section>
        ))}
    </>
  );
}

function Series({
  series,
  length,
  reload,
  onMatch,
}: {
  series: PlayoffSeries;
  length: number;
  reload?: Reload;
  onMatch?: (match: string) => void;
}) {
  const colors = useColors();
  const winner = winnerName(series);
  const sides = [
    [series.home_team_id, series.home_seed, series.home_name],
    [series.away_team_id, series.away_seed, series.away_name],
  ] as const;
  return (
    <Card padded>
      {sides.map(([team, seed, name], index) => {
        const won = team !== null && team === series.winner_team_id;
        return (
          // A trophy and a heavier name, not only colour, mark who advances.
          <View key={index} style={styles.side}>
            <AppText variant="label" muted={winner !== null && !won} style={styles.flex}>
              {seeded(seed, name)}
            </AppText>
            {won ? <Trophy size={size.icon} color={colors.primary} /> : null}
          </View>
        );
      })}
      {series.matches.map((match) => (
        <MatchCard
          key={match.match_id}
          match={match}
          details={[
            length > 1 ? p.game(match.game) : null,
            match.local_date ? formatDay(match.local_date) : t.matches.noDate,
            match.local_time,
            match.status === 'scheduled' ? null : t.matches.status[match.status],
          ]}
          onPress={
            onMatch
              ? () => onMatch(match.match_id)
              : reload
                ? () => router.push(`/match/${match.match_id}`)
                : undefined
          }
        />
      ))}
      {winner ? (
        <AppText variant="label" style={{ color: colors.success }}>
          {series.decided ? p.decidedWinner(winner) : p.winner(winner)}
        </AppText>
      ) : null}
      {series.needs_review ? <Notice kind="warning" message={p.review} /> : null}
      {series.can_decide && reload ? <Decide series={series} reload={reload} /> : null}
    </Card>
  );
}

/** Games that left no winner, such as when neither team showed up. */
function Decide({ series, reload }: { series: PlayoffSeries; reload: Reload }) {
  const [open, setOpen] = useState(!series.decided);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string>();
  const { attempt, busy, error, warning } = useConfirmable();

  if (!open) {
    return <Button kind="secondary" label={p.changeDecision} onPress={() => setOpen(true)} />;
  }
  const choose = (team: string) => {
    if (!reason.trim()) return setProblem(p.needReason);
    setProblem(undefined);
    void attempt(async (confirmed) => {
      await decideSeries(series.id, team, reason.trim(), confirmed);
      setOpen(false);
      await reload();
    });
  };
  const teams = [
    [series.home_team_id!, series.home_name!],
    [series.away_team_id!, series.away_name!],
  ] as const;

  return (
    <Section>
      {series.decided ? null : <Notice kind="warning" message={p.noWinner} />}
      <Field label={p.reason} value={reason} onChangeText={setReason} maxLength={200} />
      <Notice kind="warning" message={problem} />
      {teams
        .filter(([id]) => id !== series.winner_team_id)
        .map(([id, name]) => (
          <ConfirmButton
            key={id}
            label={p.decide(name)}
            warning={p.decideWarning}
            busy={busy}
            onConfirm={() => choose(id)}
          />
        ))}
      {warning}
      <Notice kind="error" message={error} />
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  side: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  champion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.card,
  },
});
