// One match for anyone: the score, by periods, and what each player of both teams did.
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { matchWhen, Sides } from '@/components/matches';
import { AppText, Card, Empty, Loaded, Notice, Screen, Section } from '@/components/ui';
import { publicMatch } from '@/features/api';
import type { PublicMatchDetail, PublicMatchPlayer } from '@/features/publicView';
import { t } from '@/i18n/es';
import { useLoad } from '@/lib/hooks';
import { captureFontLimit, size, space } from '@/theme';
import { useColors } from '@/theme/context';

type Stat = keyof typeof t.view.columns;

export default function PublicMatchScreen() {
  const { slug, id } = useLocalSearchParams<{ slug: string; id: string }>();
  const query = useLoad(() => publicMatch(slug, id), `${slug}/${id}`);

  return (
    // Pulling down follows a match that is being played.
    <Screen onRefresh={query.reload}>
      <Loaded {...query}>
        {(match) => (match ? <Detail match={match} /> : <Empty message={t.view.matchNotFound} />)}
      </Loaded>
    </Screen>
  );
}

function Detail({ match }: { match: PublicMatchDetail }) {
  const [home, away] = match.teams;
  const columns: Stat[] = [
    'points',
    'made_1',
    'made_2',
    ...(match.modality === '5x5' ? (['made_3'] as const) : []),
    'fouls',
  ];

  return (
    <>
      <Card padded>
        <Sides
          match={{
            home_name: home!.name,
            away_name: away!.name,
            home_score: match.home_score,
            away_score: match.away_score,
          }}
        />
        <AppText variant="label">{t.matches.status[match.status]}</AppText>
        <AppText muted>
          {`${match.competition} · ${match.category} · ${t.competition.branches[match.branch]}`}
        </AppText>
        <AppText muted>{matchWhen({ ...match, venue_name: match.venue })}</AppText>
      </Card>
      {match.periods.length > 0 ? (
        <Section title={t.view.periods}>
          <Card padded>
            {match.periods.map((period) => (
              <View
                key={period.period}
                accessible
                accessibilityLabel={`${t.sheet.period(period.period)}: ${home!.name} ${period.home}, ${away!.name} ${period.away}`}
                style={styles.line}
              >
                <AppText style={styles.name}>{t.sheet.period(period.period)}</AppText>
                <AppText style={styles.number}>{`${period.home} – ${period.away}`}</AppText>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}
      {match.status === 'finished' ? (
        <>
          {match.teams.map((team) => (
            <Section key={team.team_id} title={team.name}>
              {team.players.length === 0 ? (
                <Empty message={t.view.noPlayers} />
              ) : (
                <Players players={team.players} columns={columns} />
              )}
            </Section>
          ))}
          <AppText variant="caption" muted>
            {t.view.columnsHelp}
          </AppText>
        </>
      ) : match.status === 'forfeit' ? null : (
        <Notice kind="warning" message={t.view.noStats} />
      )}
    </>
  );
}

function Players({ players, columns }: { players: PublicMatchPlayer[]; columns: Stat[] }) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  const width = space.xxl * Math.min(Math.max(fontScale, 1), captureFontLimit);
  const cell = (text: string, key: string, header?: boolean) => (
    <AppText
      key={key}
      variant={header ? 'caption' : 'label'}
      muted={header}
      maxFontSizeMultiplier={captureFontLimit}
      style={[styles.number, { width }]}
    >
      {text}
    </AppText>
  );
  // A dash for what was never known, so it is not read as zero.
  const value = (player: PublicMatchPlayer, stat: Stat) => String(player[stat] ?? '—');

  return (
    <Card>
      <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <AppText variant="caption" muted style={styles.name}>
          {t.view.player}
        </AppText>
        {columns.map((stat) => cell(t.view.columns[stat], stat, true))}
      </View>
      {players.map((player) => (
        <View
          key={player.player_id}
          accessible
          accessibilityLabel={[
            `${player.name}, ${t.view.number(player.jersey)}`,
            ...columns.map((stat) => `${t.view.columnNames[stat]}: ${value(player, stat)}`),
          ].join('. ')}
          style={[styles.row, styles.divided, { borderColor: colors.divider }]}
        >
          <AppText style={styles.name}>{`${player.jersey} · ${player.name}`}</AppText>
          {columns.map((stat) => cell(value(player, stat), stat))}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', gap: space.md, minHeight: size.touch / 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  divided: { borderTopWidth: 1 },
  name: { flex: 1 },
  number: { textAlign: 'right', fontVariant: ['tabular-nums'] },
});
