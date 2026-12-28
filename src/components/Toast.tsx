// A short notice that leaves on its own, for what is neither serious nor permanent.
// Errors stay beside what failed, and grave actions still ask before running.
import { CircleCheck } from 'lucide-react-native';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, useReducedMotion } from '@/components/ui';
import { motion, radius, size, space } from '@/theme';
import { useColors } from '@/theme/context';

/** How long it stays, in milliseconds. */
const stay = 3000;

const ToastContext = createContext<(message: string) => void>(() => undefined);

export const useToast = () => use(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  // The id restarts the timer when the same message comes twice.
  const [toast, setToast] = useState<{ id: number; message: string }>();
  const show = useCallback((message: string) => {
    setToast((last) => ({ id: (last?.id ?? 0) + 1, message }));
    AccessibilityInfo.announceForAccessibility(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), stay);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext value={show}>
      {children}
      {toast ? <Bubble key={toast.id} message={toast.message} /> : null}
    </ToastContext>
  );
}

function Bubble({ message }: { message: string }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(shown, {
      toValue: 1,
      duration: reduced ? 0 : motion.base,
      useNativeDriver: true,
    }).start();
  }, [shown, reduced]);

  return (
    // Below the top bar, so it covers neither the buttons nor the tab bar, and
    // never takes a touch.
    <View style={[styles.place, { top: insets.top + size.row }]}>
      <Animated.View
        style={[
          styles.bubble,
          {
            backgroundColor: colors.raised,
            borderColor: colors.success,
            opacity: shown,
            transform: [
              { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [-space.md, 0] }) },
            ],
          },
        ]}
      >
        <CircleCheck size={size.icon} color={colors.success} />
        <AppText variant="label" style={styles.message}>
          {message}
        </AppText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    alignItems: 'center',
    pointerEvents: 'none',
  },
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    maxWidth: size.contentMax,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  message: { flexShrink: 1 },
});
