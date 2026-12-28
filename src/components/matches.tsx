import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { roundsLeft } from '@/features/playoffs';
import type { Match } from '@/features/types';
import { t } from '@/i18n/es';
import { formatDay } from '@/lib/validation';
import { fonts, radius, space } from '@/theme';
import { useColors } from '@/theme/context';

type Scored = Pick<Match, 'home_name' | 'away_name' | 'home_score' | 'away_score'>;
type Placed = Pick<
  Match,
  'series_round' | 'series_rounds' | 'third_place' | 'series_game'
>;

export const matchTitle = (match: Scored) =>
  match.home_score === null || match.away_score === null
    ? `${match.home_name} vs ${match.away_name}`
    : `${match.home_name} ${match.home_score} – ${match.away_score} ${match.away_name}`;

export const matchWhen = (match: Pick<Match, 'local_date' | 'local_time' | 'venue_name'>) =>
  [
    match.local_date ? formatDay(match.local_date) : t.matches.noDate,
    match.local_time,
    match.venue_name,
  ]
    .filter(Boolean)
    .join(' · ');

/** "Semifinal · Juego 2", or nothing outside the playoffs. */
export function playoffStage(match: Placed) {
  if (!match.series_round || !match.series_rounds) return null;
  const stage = match.third_place
    ? t.playoffs.thirdPlace
    : t.playoffs.stage[roundsLeft(match.series_round, match.series_rounds)];
  return [stage, match.series_game && match.series_game > 1 ? t.playoffs.game(match.series_game) : null]
    .filter(Boolean)
    .join(' · ');
}

/** Matches outside the playoffs, by round. */
export function byRound<T extends Pick<Match, 'round' | 'series_id'>>(matches: T[]) {
  const rounds = new Map<number | null, T[]>();
  for (const match of matches.filter((m) => !m.series_id)) {
    rounds.set(match.round, [...(rounds.get(match.round) ?? []), match]);
  }
  // Matches without a round go last.
  return [...rounds].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity));
}

/** Playoff matches by stage, first round first and the third place before the final. */
export function byStage<T extends Placed & Pick<Match, 'series_id'>>(matches: T[]) {
  const order = (m: T) => m.series_round! * 2 - (m.third_place ? 1 : 0);
  const stages = new Map<number, T[]>();
  for (const match of matches.filter((m) => m.series_id)) {
    stages.set(order(match), [...(stages.get(order(match)) ?? []), match]);
  }
  return [...stages].sort(([a], [b]) => a - b).map(([, items]) => items);
}

export const stageTitle = (match: Placed) =>
  match.third_place
    ? t.playoffs.thirdPlace
    : t.playoffs.stages[roundsLeft(match.series_round!, match.series_rounds!)]!;

export const divisionName = (match: Match) =>
  `${match.competition_name} · ${match.category_name} · ${t.competition.branches[match.branch]}`;

/** Both teams, one per line, with their points. */
export function Sides({ match }: { match: Scored }) {
  const { home_score: home, away_score: away } = match;
  const sides = [
    { name: match.home_name, score: home, won: (home ?? 0) > (away ?? 0) },
    { name: match.away_name, score: away, won: (away ?? 0) > (home ?? 0) },
  ];
  return sides.map((side, index) => (
    <View key={index} style={styles.side}>
      {/* The winner is heavier, not only brighter. */}
      <AppText
        variant="label"
        muted={!side.won && side.score !== null}
        style={[styles.name, side.won && styles.won]}
      >
        {side.name}
      </AppText>
      {side.score === null ? null : (
        <AppText variant="heading" muted={!side.won} style={styles.score}>
          {side.score}
        </AppText>
      )}
    </View>
  ));
}

export function MatchRow({
  match,
  showDivision,
  note,
  onPress,
}: {
  match: Match;
  showDivision?: boolean;
  /** An extra line, such as the offline state. */
  note?: string | null;
  /** Instead of opening the match. */
  onPress?: () => void;
}) {
  const details = [
    showDivision ? divisionName(match) : null,
    playoffStage(match),
    matchWhen(match),
    match.status === 'scheduled' ? null : t.matches.status[match.status],
    note,
  ];
  return (
    <MatchCard
      match={match}
      details={details}
      onPress={onPress ?? (() => router.push(`/match/${match.match_id}`))}
    />
  );
}

export function MatchCard({
  match,
  details,
  onPress,
}: {
  match: Scored;
  details: (string | null | undefined)[];
  /** Without it the card only informs. */
  onPress?: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessible
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[matchTitle(match), ...details].filter(Boolean).join(', ')}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.raised : colors.surface, borderColor: colors.divider },
      ]}
    >
      <Sides match={match} />
      <AppText variant="caption" muted>
        {details.filter(Boolean).join('\n')}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.xs, padding: space.lg, borderWidth: 1, borderRadius: radius.card },
  side: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { flex: 1 },
  won: { fontFamily: fonts.heavy },
  score: { fontVariant: ['tabular-nums'] },
});
