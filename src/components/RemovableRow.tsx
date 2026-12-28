// A row with an action that takes something away: a visible button, and the
// same by swiping. With a warning, it asks before doing it.
import type { LucideIcon } from 'lucide-react-native';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Panel } from '@/components/Panel';
import { AppText, Button, ListRow, Notice } from '@/components/ui';
import { t } from '@/i18n/es';
import { radius, size, space } from '@/theme';
import { useColors } from '@/theme/context';

export function RemovableRow({
  title,
  subtitle,
  leading,
  onPress,
  icon: Icon,
  action,
  warning,
  busy,
  onRemove,
}: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  onPress?: () => void;
  icon: LucideIcon;
  /** What the button says, such as "Borrar sede Norte". */
  action: string;
  warning?: string;
  busy?: boolean;
  onRemove: () => void;
}) {
  const colors = useColors();
  const swipe = useRef<SwipeableMethods>(null);
  const [asking, setAsking] = useState(false);
  const ask = () => {
    swipe.current?.close();
    if (warning) setAsking(true);
    else onRemove();
  };

  return (
    <>
      <ReanimatedSwipeable
        ref={swipe}
        enabled={!busy}
        overshootRight={false}
        renderRightActions={() => (
          // The visible button already says it to screen readers.
          <Pressable
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onPress={ask}
            style={[styles.swiped, { backgroundColor: colors.error }]}
          >
            <Icon size={size.icon} color={colors.onError} />
          </Pressable>
        )}
      >
        <ListRow
          title={title}
          subtitle={subtitle}
          leading={leading}
          onPress={onPress}
          trailing={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={action}
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={ask}
              style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.raised }]}
            >
              <Icon size={size.icon} color={colors.error} />
            </Pressable>
          }
        />
      </ReanimatedSwipeable>
      <Panel visible={asking} title={action} onClose={() => setAsking(false)}>
        <Notice kind="warning" message={warning} />
        {action.includes(title) ? null : <AppText>{title}</AppText>}
        <Button
          kind="danger"
          label={`${t.common.confirm}: ${action}`}
          busy={busy}
          onPress={() => {
            setAsking(false);
            onRemove();
          }}
        />
        <Button kind="secondary" label={t.common.cancel} onPress={() => setAsking(false)} />
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    width: size.touch,
    height: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  swiped: {
    width: size.capture,
    marginLeft: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.card,
  },
});
