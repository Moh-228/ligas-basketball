import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, ChoiceGroup, Empty, Loaded, Screen } from '@/components/ui';
import { getDivision, getPlayerStats } from '@/features/api';
import type { DivisionStats, LeaderCategory } from '@/features/types';
import { t } from '@/i18n/es';
import { useLoad } from '@/lib/hooks';
import { colors, radius, size, space } from '@/theme';

const s = t.stats;

export default function LeadersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const [division, stats] = await Promise.all([getDivision(id), getPlayerStats(id)]);
    return { division, stats };
  }, id);

  return (
    <Screen>
      <Loaded {...query}>
        {({ division, stats }) => (
          <>
            <AppText variant="title">
              {`${division.categories.name} · ${t.competition.branches[division.branch]}`}
            </AppText>
            <Leaders stats={stats} />
          </>
        )}
      </Loaded>
    </Screen>
  );
}

function Leaders({ stats }: { stats: DivisionStats }) {
  const [category, setCategory] = useState<LeaderCategory>('points_average');
  const categories: LeaderCategory[] =
    stats.modality === '5x5'
      ? ['points_average', 'points', 'made_3', 'made_2', 'made_1']
      : ['points_average', 'points', 'made_2', 'made_1'];
  const players = new Map(stats.players.map((player) => [player.player_id, player]));
  const rows = stats.leaders.filter((leader) => leader.category === category);

  return (
    <>
      <ChoiceGroup
        label={s.category}
        value={category}
        onChange={setCategory}
        options={categories.map((value) => ({ value, label: s.categories[value] }))}
      />
      {category === 'points_average' ? (
        <AppText variant="caption" muted>
          {s.averageRule}
        </AppText>
      ) : null}
      {rows.length === 0 ? <Empty message={s.noLeaders} /> : null}
      <View style={styles.list}>
        {rows.map((leader) => {
          const player = players.get(leader.player_id);
          const value =
            category === 'points_average' ? leader.value.toFixed(1) : String(leader.value);
          const note =
            leader.known_games < leader.games
              ? s.known(leader.known_games, leader.games)
              : s.games(leader.games);
          return (
            <View
              key={leader.player_id}
              style={styles.row}
              accessible
              accessibilityLabel={`${s.position(
                leader.position,
                player?.name ?? '',
                player?.team_name ?? '',
                value,
              )}. ${note}`}
            >
              <AppText variant="label" style={styles.position}>
                {leader.position}
              </AppText>
              <View style={styles.name}>
                <AppText variant="label">{player?.name}</AppText>
                <AppText variant="caption" muted>
                  {`${player?.team_name} · ${note}`}
                </AppText>
              </View>
              <AppText variant="heading" accessibilityRole="text" style={styles.value}>
                {value}
              </AppText>
            </View>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  row: {
    minHeight: size.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radius.card,
  },
  position: { minWidth: size.icon, fontVariant: ['tabular-nums'] },
  name: { flex: 1 },
  value: { fontVariant: ['tabular-nums'] },
});
