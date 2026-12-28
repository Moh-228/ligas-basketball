import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { LeaderList } from '@/components/LeaderList';
import { AppText, Chips, Empty, Loaded, Screen } from '@/components/ui';
import { getDivision, getPlayerStats } from '@/features/api';
import type { DivisionStats, LeaderCategory } from '@/features/types';
import { t } from '@/i18n/es';
import { useLoad } from '@/lib/hooks';

const s = t.stats;

export default function LeadersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const [division, stats] = await Promise.all([getDivision(id), getPlayerStats(id)]);
    return { division, stats };
  }, id);
  const data = query.data;

  return (
    <Screen
      title={
        data
          ? `${data.division.categories.name} · ${t.competition.branches[data.division.branch]}`
          : undefined
      }
      barTitle={s.leaders}
      onRefresh={query.reload}
    >
      <Loaded {...query}>{({ stats }) => <Leaders id={id} stats={stats} />}</Loaded>
    </Screen>
  );
}

function Leaders({ id, stats }: { id: string; stats: DivisionStats }) {
  const [category, setCategory] = useState<LeaderCategory>('points_average');
  const categories: LeaderCategory[] =
    stats.modality === '5x5'
      ? ['points_average', 'points', 'made_3', 'made_2', 'made_1']
      : ['points_average', 'points', 'made_2', 'made_1'];
  const players = new Map(stats.players.map((player) => [player.player_id, player]));
  const rows = stats.leaders.filter((leader) => leader.category === category);

  return (
    <>
      <Chips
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
      {rows.length === 0 ? (
        <Empty
          message={s.noLeaders}
          action={{ label: t.common.goToSchedule, onPress: () => router.push(`/schedule/${id}`) }}
        />
      ) : null}
      <LeaderList
        rows={rows.map((leader) => {
          const player = players.get(leader.player_id);
          return {
            key: leader.player_id,
            position: leader.position,
            name: player?.name ?? '',
            team: player?.team_name ?? '',
            value:
              category === 'points_average' ? leader.value.toFixed(1) : String(leader.value),
            note:
              leader.known_games < leader.games
                ? s.known(leader.known_games, leader.games)
                : s.games(leader.games),
          };
        })}
      />
    </>
  );
}
