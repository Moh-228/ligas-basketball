// The bracket, one round under another: a wide tree does not fit a phone.
import { router } from 'expo-router';
import { Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useConfirmable } from '@/components/Confirmable';
import { AppText, Button, ConfirmButton, Field, ListRow, Notice, Section } from '@/components/ui';
import { decideSeries } from '@/features/api';
import { roundsLeft } from '@/features/playoffs';
import type { Playoffs, PlayoffSeries } from '@/features/types';
import { t } from '@/i18n/es';
import { formatDay } from '@/lib/validation';
import { colors, radius, size, space } from '@/theme';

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
}: {
  bracket: NonNullable<Playoffs['bracket']>;
  /** Absent in the public view, where nothing opens or changes. */
  reload?: Reload;
}) {
  const rounds = Math.log2(bracket.size);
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
        <View style={styles.champion}>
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
      {Array.from({ length: rounds }, (_, index) => index + 1).map((round) => (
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
              />
            ))}
        </Section>
      ))}
      {bracket.series
        .filter((s) => s.is_third_place)
        .map((series) => (
          <Section key={series.id} title={p.thirdPlace}>
            <Series series={series} length={bracket.series_length} reload={reload} />
          </Section>
        ))}
    </>
  );
}

function Series({
  series,
  length,
  reload,
}: {
  series: PlayoffSeries;
  length: number;
  reload?: Reload;
}) {
  const winner = winnerName(series);
  return (
    <View style={styles.card}>
      <AppText variant="label">{seeded(series.home_seed, series.home_name)}</AppText>
      <AppText variant="label">{seeded(series.away_seed, series.away_name)}</AppText>
      {series.matches.map((match) => (
        <ListRow
          key={match.match_id}
          title={
            match.home_score === null || match.away_score === null
              ? `${match.home_name} vs ${match.away_name}`
              : `${match.home_name} ${match.home_score} – ${match.away_score} ${match.away_name}`
          }
          subtitle={[
            length > 1 ? p.game(match.game) : null,
            match.local_date ? formatDay(match.local_date) : t.matches.noDate,
            match.local_time,
            match.status === 'scheduled' ? null : t.matches.status[match.status],
          ]
            .filter(Boolean)
            .join(' · ')}
          onPress={reload ? () => router.push(`/match/${match.match_id}`) : undefined}
        />
      ))}
      {winner ? (
        <AppText variant="label" style={{ color: colors.success }}>
          {series.decided ? p.decidedWinner(winner) : p.winner(winner)}
        </AppText>
      ) : null}
      {series.needs_review ? <Notice kind="warning" message={p.review} /> : null}
      {series.can_decide && reload ? <Decide series={series} reload={reload} /> : null}
    </View>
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
  champion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    backgroundColor: colors.accent,
    borderRadius: radius.card,
  },
  card: {
    gap: space.sm,
    padding: space.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radius.card,
  },
});
