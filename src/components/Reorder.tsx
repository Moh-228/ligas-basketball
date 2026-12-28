// A short list whose order is changed with buttons, not by dragging.
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { t } from '@/i18n/es';
import { radius, size, space } from '@/theme';
import { useColors } from '@/theme/context';

export function Reorder({
  items,
  busy,
  onChange,
}: {
  items: { key: string; label: string }[];
  busy?: boolean;
  onChange: (keys: string[]) => void;
}) {
  const colors = useColors();
  const move = (from: number, to: number) => {
    const keys = items.map((item) => item.key);
    keys.splice(to, 0, ...keys.splice(from, 1));
    onChange(keys);
  };
  return (
    <View style={styles.list}>
      {items.map((item, index) => (
        <View
          key={item.key}
          style={[styles.row, { backgroundColor: colors.raised, borderColor: colors.divider }]}
        >
          <AppText variant="label" style={styles.label}>
            {`${index + 1}. ${item.label}`}
          </AppText>
          {(
            [
              [ChevronUp, index - 1, t.standings.up(item.label)],
              [ChevronDown, index + 1, t.standings.down(item.label)],
            ] as const
          ).map(([Icon, to, label]) => {
            const disabled = busy || to < 0 || to >= items.length;
            return (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={() => move(index, to)}
                style={({ pressed }) => [
                  styles.button,
                  { borderColor: colors.border },
                  pressed && styles.pressed,
                  disabled && styles.disabled,
                ]}
              >
                <Icon size={size.icon} color={colors.primary} />
              </Pressable>
            );
          })}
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
    gap: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    borderWidth: 1,
    borderRadius: radius.control,
  },
  label: { flex: 1 },
  button: {
    width: size.touch,
    height: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.3 },
});
