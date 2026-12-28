import { StyleSheet, View } from 'react-native';
import { AppText, Badge } from '@/components/ui';
import { t } from '@/i18n/es';
import { radius, size, space } from '@/theme';
import { useColors } from '@/theme/context';

export interface LeaderRow {
  key: string;
  position: number;
  name: string;
  team: string;
  value: string;
  note: string;
}

export function LeaderList({ rows }: { rows: LeaderRow[] }) {
  const colors = useColors();
  return (
    <View style={styles.list}>
      {rows.map((row) => {
        const first = row.position === 1;
        return (
          <View
            key={row.key}
            style={[
              styles.row,
              {
                backgroundColor: colors.surface,
                borderColor: first ? colors.primary : colors.divider,
              },
            ]}
            accessible
            accessibilityLabel={`${t.stats.position(row.position, row.name, row.team, row.value)}. ${row.note}`}
          >
            <Badge text={String(row.position)} highlight={first} />
            <View style={styles.name}>
              <AppText variant="label">{row.name}</AppText>
              <AppText variant="caption" muted>
                {`${row.team} · ${row.note}`}
              </AppText>
            </View>
            <AppText
              variant={first ? 'title' : 'heading'}
              accessibilityRole="text"
              style={styles.value}
            >
              {row.value}
            </AppText>
          </View>
        );
      })}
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
    padding: space.md,
    paddingRight: space.lg,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  name: { flex: 1 },
  value: { fontVariant: ['tabular-nums'] },
});
