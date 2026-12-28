import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { t } from '@/i18n/es';
import { colors, radius, size, space } from '@/theme';

export interface LeaderRow {
  key: string;
  position: number;
  name: string;
  team: string;
  value: string;
  note: string;
}

export function LeaderList({ rows }: { rows: LeaderRow[] }) {
  return (
    <View style={styles.list}>
      {rows.map((row) => (
        <View
          key={row.key}
          style={styles.row}
          accessible
          accessibilityLabel={`${t.stats.position(row.position, row.name, row.team, row.value)}. ${row.note}`}
        >
          <AppText variant="label" style={styles.position}>
            {row.position}
          </AppText>
          <View style={styles.name}>
            <AppText variant="label">{row.name}</AppText>
            <AppText variant="caption" muted>
              {`${row.team} · ${row.note}`}
            </AppText>
          </View>
          <AppText variant="heading" accessibilityRole="text" style={styles.value}>
            {row.value}
          </AppText>
        </View>
      ))}
    </View>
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
