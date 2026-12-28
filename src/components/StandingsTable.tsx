// One table: compact columns, the rest of the numbers on tap. With large system
// text the columns no longer fit, so each team becomes its own block.
import { TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText, Card } from '@/components/ui';
import type { Modality, StandingRow } from '@/features/types';
import { t } from '@/i18n/es';
import { fonts, radius, size, space } from '@/theme';
import { useColors } from '@/theme/context';

const difference = (row: StandingRow) => {
  const value = row.points_for - row.points_against;
  return value > 0 ? `+${value}` : String(value);
};

export function StandingsTable({ rows, modality }: { rows: StandingRow[]; modality: Modality }) {
  const colors = useColors();
  const [open, setOpen] = useState<string>();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.3;
  const s = t.standings;
  // 3x3 is ordered by wins, so it has no points column.
  const hasPoints = modality === '5x5';
  const columns: { label: string; width: number; value: (row: StandingRow) => string }[] = [
    { label: s.played, width: 28, value: (row) => String(row.played) },
    { label: s.wins, width: 24, value: (row) => String(row.wins) },
    { label: s.losses, width: 24, value: (row) => String(row.losses) },
    { label: s.diff, width: 44, value: difference },
    ...(hasPoints
      ? [{ label: s.points, width: 36, value: (row: StandingRow) => String(row.table_points) }]
      : []),
  ];
  // What orders the table stands out: points, or wins in 3x3.
  const key = hasPoints ? s.points : s.wins;
  const cell = (width: number) => [styles.cell, { width: width * fontScale }];

  return (
    <Card>
      {stacked ? null : (
        // Each row reads itself out, so the header would only repeat.
        <View
          style={[styles.line, styles.header]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <AppText variant="caption" muted style={cell(size.badge)}>
            {s.position}
          </AppText>
          <AppText variant="caption" muted style={styles.name}>
            {s.team}
          </AppText>
          {columns.map((column) => (
            <AppText key={column.label} variant="caption" muted style={cell(column.width)}>
              {column.label}
            </AppText>
          ))}
        </View>
      )}
      {rows.map((row) => {
        const expanded = open === row.team_id;
        const first = row.position === 1;
        return (
          <Pressable
            key={row.team_id}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={[
              s.spoken({
                position: row.position,
                name: row.name,
                played: row.played,
                wins: row.wins,
                losses: row.losses,
                diff: difference(row),
                points: hasPoints ? row.table_points : undefined,
              }),
              row.tied ? s.unresolved : row.tiebreaker ? s.by[row.tiebreaker] : '',
              expanded ? s.detail(row.points_for, row.points_against, row.forfeits) : '',
            ].join(' ')}
            onPress={() => setOpen(expanded ? undefined : row.team_id)}
            style={({ pressed }) => [
              styles.row,
              { borderTopColor: colors.divider },
              expanded && { backgroundColor: colors.primarySoft },
              pressed && { backgroundColor: colors.raised },
            ]}
          >
            <View style={styles.line}>
              <View
                style={[
                  styles.badge,
                  { width: size.badge * fontScale, minHeight: size.badge * fontScale },
                  { backgroundColor: first ? colors.primary : colors.raised },
                ]}
              >
                <AppText variant="label" style={first ? { color: colors.onPrimary } : null}>
                  {row.position}
                </AppText>
              </View>
              <AppText variant="label" style={styles.name}>
                {row.name}
              </AppText>
              {stacked
                ? null
                : columns.map((column) => (
                    <AppText
                      key={column.label}
                      muted={column.label !== key}
                      style={[cell(column.width), column.label === key && styles.key]}
                    >
                      {column.value(row)}
                    </AppText>
                  ))}
            </View>
            {stacked ? (
              <AppText style={styles.extra}>
                {columns.map((column) => `${column.label} ${column.value(row)}`).join(' · ')}
              </AppText>
            ) : null}
            {row.tied ? (
              <View style={[styles.unresolved, { backgroundColor: colors.warningFill }]}>
                <TriangleAlert size={size.icon} color={colors.onWarning} />
                <AppText variant="caption" style={{ color: colors.onWarning }}>
                  {s.unresolved}
                </AppText>
              </View>
            ) : null}
            {expanded ? (
              <>
                <View style={[styles.stats, styles.extra]}>
                  {(
                    [
                      [s.pointsFor, row.points_for],
                      [s.pointsAgainst, row.points_against],
                      [s.forfeits, row.forfeits],
                    ] as const
                  ).map(([label, value]) => (
                    <View key={label} style={[styles.stat, { backgroundColor: colors.surface }]}>
                      <AppText variant="heading">{value}</AppText>
                      <AppText variant="caption" muted>
                        {label}
                      </AppText>
                    </View>
                  ))}
                </View>
                {row.tiebreaker ? (
                  <AppText variant="caption" muted style={styles.extra}>
                    {s.by[row.tiebreaker]}
                  </AppText>
                ) : null}
              </>
            ) : null}
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm },
  header: { paddingVertical: space.sm },
  row: {
    minHeight: size.row,
    justifyContent: 'center',
    paddingVertical: space.sm,
    gap: space.sm,
    borderTopWidth: 1,
  },
  badge: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  cell: { textAlign: 'center', fontVariant: ['tabular-nums'] },
  key: { fontFamily: fonts.heavy },
  name: { flex: 1 },
  extra: { paddingHorizontal: space.sm },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { flexGrow: 1, alignItems: 'center', padding: space.sm, borderRadius: radius.control },
  // Words and an icon, not only colour, say that it is unresolved.
  unresolved: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    marginHorizontal: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
  },
});
