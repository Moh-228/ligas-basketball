// An uneven grid of shortcuts: the wide ones matter more.
import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText } from '@/components/ui';
import { radius, size, space } from '@/theme';
import { useColors } from '@/theme/context';

export function Tiles({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

export function Tile({
  icon: Icon,
  title,
  subtitle,
  wide,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  wide?: boolean;
  /** Without it the tile only informs. */
  onPress?: () => void;
}) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  // With large text two columns cut the words.
  const full = wide || fontScale > 1.3;
  return (
    <Pressable
      accessible
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        full ? styles.full : styles.half,
        { backgroundColor: pressed ? colors.raised : colors.surface, borderColor: colors.divider },
      ]}
    >
      <Icon size={size.icon} color={onPress ? colors.primary : colors.textMuted} />
      <View>
        <AppText variant="label">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" muted>
            {subtitle}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    minHeight: size.player,
    justifyContent: 'space-between',
    gap: space.md,
    padding: space.lg,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  full: { width: '100%', minHeight: size.row },
  half: { flexBasis: '45%', flexGrow: 1 },
});
