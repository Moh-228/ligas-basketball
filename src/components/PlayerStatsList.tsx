// Totals and averages of a team, one row per player; the detail opens on tap.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Badge, Empty, ListRow } from '@/components/ui';
import type { Modality, PlayerStats } from '@/features/types';
import { t } from '@/i18n/es';
import { byJersey } from '@/lib/validation';
import { radius, space } from '@/theme';
import { useColors } from '@/theme/context';

const s = t.stats;
/** A dash for what was never known, so it is not read as zero. */
const total = (value: number | null) => (value === null ? '—' : String(value));
const average = (value: number | null) => (value === null ? '—' : value.toFixed(1));

export function PlayerStatsList({
  players,
  modality,
}: {
  players: PlayerStats[];
  modality: Modality;
}) {
  const colors = useColors();
  const [open, setOpen] = useState<string>();
  if (players.length === 0) return <Empty message={s.empty} />;

  return (
    <>
      {[...players]
        .sort((a, b) => byJersey(a.jersey, b.jersey))
        .map((player) => {
          const lines = [
            [s.points, player.points, player.points_average, player.points_games],
            ...(modality === '5x5'
              ? [[s.categories.made_3, player.made_3, player.made_3_average, player.made_3_games]]
              : []),
            [s.categories.made_2, player.made_2, player.made_2_average, player.made_2_games],
            [s.categories.made_1, player.made_1, player.made_1_average, player.made_1_games],
            [s.fouls, player.fouls, player.fouls_average, player.fouls_games],
          ] as [string, number | null, number | null, number][];
          return (
            <View key={player.player_id} style={styles.player}>
              <ListRow
                leading={<Badge text={String(player.jersey)} />}
                title={player.name}
                subtitle={s.summary(s.games(player.games), average(player.points_average))}
                onPress={() =>
                  setOpen(open === player.player_id ? undefined : player.player_id)
                }
              />
              {open === player.player_id ? (
                <View style={styles.tiles}>
                  {lines.map(([label, sum, mean, known]) => (
                    <View
                      key={label}
                      accessible
                      accessibilityLabel={[
                        s.line(label, total(sum), average(mean)),
                        known < player.games ? s.known(known, player.games) : '',
                      ].join(' ')}
                      style={[styles.tile, { backgroundColor: colors.raised }]}
                    >
                      <AppText variant="caption" muted>
                        {label}
                      </AppText>
                      <AppText variant="heading">{total(sum)}</AppText>
                      <AppText variant="caption" muted>
                        {s.perGame(average(mean))}
                      </AppText>
                      {known < player.games ? (
                        <AppText variant="caption" muted>
                          {s.known(known, player.games)}
                        </AppText>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
    </>
  );
}

const styles = StyleSheet.create({
  player: { gap: space.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '45%', padding: space.md, borderRadius: radius.control },
});
