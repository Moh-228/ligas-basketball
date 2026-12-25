// One table: compact columns, the rest of the numbers on tap. With large system
// text the columns no longer fit, so each team becomes its own block.
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText } from '@/components/ui';
import type { Modality, StandingRow } from '@/features/types';
import { t } from '@/i18n/es';
import { colors, radius, size, space } from '@/theme';

const difference = (row: StandingRow) => {
  const value = row.points_for - row.points_against;
  return value > 0 ? `+${value}` : String(value);
};

export function StandingsTable({ rows, modality }: { rows: StandingRow[]; modality: Modality }) {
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
  const cell = (width: number) => [styles.cell, { width: width * fontScale }];

  return (
    <View style={styles.table}>
      {stacked ? null : (
        // Each row reads itself out, so the header would only repeat.
        <View
          style={[styles.line, styles.header]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <AppText variant="caption" muted style={cell(28)}>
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
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.line}>
              <AppText variant="label" style={cell(28)}>
                {row.position}
              </AppText>
              <AppText variant="label" style={styles.name}>
                {row.name}
              </AppText>
              {stacked
                ? null
                : columns.map((column) => (
                    <AppText
                      key={column.label}
                      variant={column.label === s.points ? 'label' : 'body'}
                      style={cell(column.width)}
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
              <AppText variant="caption" style={styles.unresolved}>
                {s.unresolved}
              </AppText>
            ) : null}
            {expanded ? (
              <>
                <AppText variant="caption" muted style={styles.extra}>
                  {s.detail(row.points_for, row.points_against, row.forfeits)}
                </AppText>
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
    </View>
  );
}

const styles = StyleSheet.create({
  table: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm },
  header: { paddingVertical: space.xs },
  row: {
    minHeight: size.row,
    justifyContent: 'center',
    paddingVertical: space.sm,
    gap: space.xs,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  pressed: { opacity: 0.7 },
  cell: { textAlign: 'center', fontVariant: ['tabular-nums'] },
  name: { flex: 1 },
  extra: { paddingHorizontal: space.sm },
  // Words, not only colour, say that it is unresolved.
  unresolved: {
    alignSelf: 'flex-start',
    marginHorizontal: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.control,
    backgroundColor: colors.warningFill,
    color: colors.onWarning,
  },
});
