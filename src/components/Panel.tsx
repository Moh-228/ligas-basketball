// A panel that comes up from the bottom. It closes with its button, by tapping
// outside, with the back button or by dragging its handle down.
import { BlurView } from 'expo-blur';
import { X } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, useReducedMotion } from '@/components/ui';
import { t } from '@/i18n/es';
import { radius, size, space } from '@/theme';
import { useColors } from '@/theme/context';

/** How far the handle has to travel to close the panel. */
const dismissDistance = 80;

export function Panel({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [drag] = useState(() => new Animated.Value(0));
  const back = () => Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
  const handle = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_event, gesture) => drag.setValue(Math.max(gesture.dy, 0)),
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dy > dismissDistance) onClose();
      else back();
    },
    onPanResponderTerminate: back,
  });
  const blurred = Platform.OS === 'ios';

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? 'none' : 'slide'}
      onShow={() => drag.setValue(0)}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t.common.close}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.panel,
            { borderColor: colors.divider, transform: [{ translateY: drag }] },
            !blurred && { backgroundColor: colors.raised },
          ]}
        >
          {blurred ? <BlurView tint="dark" intensity={90} style={StyleSheet.absoluteFill} /> : null}
          <View {...handle.panHandlers} style={styles.grip}>
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
          </View>
          <View style={styles.header}>
            <AppText variant="heading" style={styles.title}>
              {title}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.common.close}
              onPress={onClose}
              style={({ pressed }) => [styles.close, pressed && { backgroundColor: colors.surface }]}
            >
              <X size={size.icon} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.lg }]}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, minHeight: size.row, backgroundColor: 'black', opacity: 0.6 },
  panel: {
    maxHeight: '85%',
    width: '100%',
    maxWidth: size.contentMax,
    alignSelf: 'center',
    borderTopWidth: 1,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    overflow: 'hidden',
  },
  grip: { alignItems: 'center', paddingVertical: space.md },
  handle: { width: size.touch, height: space.xs, borderRadius: radius.pill },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg },
  title: { flex: 1 },
  close: {
    width: size.touch,
    height: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  content: { gap: space.md, padding: space.lg },
});
