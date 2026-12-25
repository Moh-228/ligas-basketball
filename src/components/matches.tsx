import { router } from 'expo-router';
import { ListRow } from '@/components/ui';
import { roundsLeft } from '@/features/playoffs';
import type { Match } from '@/features/types';
import { t } from '@/i18n/es';
import { formatDay } from '@/lib/validation';

export const matchTitle = (match: Match) =>
  match.home_score === null || match.away_score === null
    ? `${match.home_name} vs ${match.away_name}`
    : `${match.home_name} ${match.home_score} – ${match.away_score} ${match.away_name}`;

export const matchWhen = (match: Match) =>
  [
    match.local_date ? formatDay(match.local_date) : t.matches.noDate,
    match.local_time,
    match.venue_name,
  ]
    .filter(Boolean)
    .join(' · ');

/** "Semifinal · Juego 2", or nothing outside the playoffs. */
export function playoffStage(match: Match) {
  if (!match.series_round || !match.series_rounds) return null;
  const stage = match.third_place
    ? t.playoffs.thirdPlace
    : t.playoffs.stage[roundsLeft(match.series_round, match.series_rounds)];
  return [stage, match.series_game && match.series_game > 1 ? t.playoffs.game(match.series_game) : null]
    .filter(Boolean)
    .join(' · ');
}

export const divisionName = (match: Match) =>
  `${match.competition_name} · ${match.category_name} · ${t.competition.branches[match.branch]}`;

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
    <ListRow
      title={matchTitle(match)}
      subtitle={details.filter(Boolean).join('\n')}
      onPress={onPress ?? (() => router.push(`/match/${match.match_id}`))}
    />
  );
}
