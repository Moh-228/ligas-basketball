// Shared building blocks. Every screen is made of these.
import { Stack } from 'expo-router';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  CircleCheck,
  Eye,
  EyeOff,
  TriangleAlert,
} from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/i18n/es';
import { captureFontLimit, motion, radius, size, space, type } from '@/theme';
import { useColors } from '@/theme/context';

type TextVariant = keyof typeof type;

export function AppText({
  variant = 'body',
  muted,
  style,
  ...props
}: TextProps & { variant?: TextVariant; muted?: boolean }) {
  const colors = useColors();
  const isHeader = variant === 'title' || variant === 'heading';
  return (
    <Text
      accessibilityRole={isHeader ? 'header' : undefined}
      {...props}
      style={[type[variant], { color: muted ? colors.textMuted : colors.text }, style]}
    />
  );
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => listener.remove();
  }, []);
  return reduced;
}

/** Where the floating tab bar sits, so screens can leave room for it. */
export function useTabBar() {
  const { bottom } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const height = size.tabBar * Math.min(Math.max(fontScale, 1), captureFontLimit);
  const offset = Math.max(bottom, space.md);
  return { height, offset, space: height + offset };
}

export function Screen({
  title,
  subtitle,
  barTitle,
  tabbed,
  onRefresh,
  children,
}: {
  /** A large title that moves to the top bar once it scrolls away. */
  title?: string;
  subtitle?: string;
  /** What the top bar says while the large title is in sight. */
  barTitle?: string;
  /** A main tab: no top bar, and the floating tab bar covers its end. */
  tabbed?: boolean;
  /** Pull down to load again. */
  onRefresh?: () => Promise<void>;
  children: ReactNode;
}) {
  const colors = useColors();
  const tabBar = useTabBar();
  const [refreshing, setRefreshing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const headerHeight = useRef(0);
  return (
    <SafeAreaView
      edges={tabbed ? ['top', 'left', 'right'] : ['bottom', 'left', 'right']}
      style={[styles.flex, { backgroundColor: colors.background }]}
    >
      {title && !tabbed ? <Stack.Screen options={{ title: collapsed ? title : (barTitle ?? '') }} /> : null}
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            tabbed && { paddingBottom: tabBar.space + space.lg },
          ]}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void onRefresh().finally(() => setRefreshing(false));
                }}
                tintColor={colors.primary}
                colors={[colors.primary]}
                progressBackgroundColor={colors.raised}
              />
            ) : undefined
          }
          scrollEventThrottle={16}
          onScroll={
            title && !tabbed
              ? (event) =>
                  setCollapsed(
                    event.nativeEvent.contentOffset.y > headerHeight.current && headerHeight.current > 0,
                  )
              : undefined
          }
        >
          {title ? (
            <View onLayout={(event) => (headerHeight.current = event.nativeEvent.layout.height)}>
              <AppText variant="title">{title}</AppText>
              {subtitle ? <AppText muted>{subtitle}</AppText> : null}
            </View>
          ) : null}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Card({ children, padded }: { children: ReactNode; padded?: boolean }) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.card,
        padded && styles.disclosed,
        { backgroundColor: colors.surface, borderColor: colors.divider },
      ]}
    >
      {children}
    </View>
  );
}

/** A section that stays folded until asked for. */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  // Once opened it stays mounted, so folding it does not lose what was typed.
  const [opened, setOpened] = useState(false);
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(!open);
          setOpened(true);
        }}
        style={({ pressed }) => [styles.disclosure, pressed && { backgroundColor: colors.raised }]}
      >
        <AppText variant="label" style={styles.flex}>
          {title}
        </AppText>
        <Icon size={size.icon} color={colors.textMuted} />
      </Pressable>
      {opened ? <View style={[styles.disclosed, !open && styles.folded]}>{children}</View> : null}
    </Card>
  );
}

/** One row of pill filters that scrolls sideways. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map((option) => (
        <Choice
          key={option.value}
          role="radio"
          label={option.label}
          selected={option.value === value}
          onPress={() => onChange(option.value)}
        />
      ))}
    </ScrollView>
  );
}

/** A pill that is on or off. */
function Choice({
  role,
  label,
  selected,
  onPress,
}: {
  role: 'radio' | 'checkbox';
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  // Several answers: a tick and a soft fill, so they do not flood the screen with colour
  // nor depend on it. One answer: the solid pill.
  const ticked = role === 'checkbox' && selected;
  const solid = role === 'radio' && selected;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        {
          borderColor: selected ? colors.primary : colors.border,
          backgroundColor: solid ? colors.primary : ticked ? colors.primarySoft : colors.surface,
        },
        pressed && styles.pressed,
      ]}
    >
      {ticked ? <Check size={size.icon} color={colors.primary} /> : null}
      <AppText variant="label" style={solid ? { color: colors.onPrimary } : null}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? <AppText variant="heading">{title}</AppText> : null}
      {children}
    </View>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  busy = false,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  busy?: boolean;
}) {
  const colors = useColors();
  const look = {
    primary: { fill: colors.primary, pressed: colors.primaryPressed, edge: colors.primary, ink: colors.onPrimary },
    secondary: { fill: 'transparent', pressed: colors.raised, edge: colors.border, ink: colors.text },
    danger: { fill: colors.error, pressed: colors.error, edge: colors.error, ink: colors.onError },
  }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? look.pressed : look.fill, borderColor: look.edge },
        (busy || (pressed && kind === 'danger')) && styles.pressed,
      ]}
    >
      {busy ? <ActivityIndicator color={look.ink} /> : null}
      <AppText variant="label" style={{ color: look.ink, textAlign: 'center' }}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** A destructive action that asks before running. */
export function ConfirmButton({
  label,
  warning,
  onConfirm,
  busy,
}: {
  label: string;
  warning: string;
  onConfirm: () => void;
  busy?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button kind="secondary" label={label} onPress={() => setAsking(true)} />;
  return (
    <View style={styles.confirm}>
      <Notice kind="warning" message={warning} />
      <Button kind="danger" label={`${t.common.confirm}: ${label}`} busy={busy} onPress={onConfirm} />
      <Button kind="secondary" label={t.common.cancel} onPress={() => setAsking(false)} />
    </View>
  );
}

export function Field({
  label,
  help,
  error,
  ...props
}: TextInputProps & { label: string; help?: string; error?: string }) {
  const colors = useColors();
  // A password can be looked at while it is typed.
  const secret = props.secureTextEntry;
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <View>
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error ?? help}
          placeholderTextColor={colors.textMuted}
          {...props}
          secureTextEntry={secret && !shown}
          style={[
            styles.input,
            { borderColor: colors.border, backgroundColor: colors.surface, color: colors.text },
            secret && styles.inputSecret,
            error ? [styles.inputError, { borderColor: colors.error }] : null,
          ]}
        />
        {secret ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? t.common.hidePassword : t.common.showPassword}
            onPress={() => setShown(!shown)}
            style={({ pressed }) => [styles.reveal, pressed && styles.pressed]}
          >
            <Icon size={size.icon} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {help ? (
        <AppText variant="caption" muted>
          {help}
        </AppText>
      ) : null}
      {error ? <Notice kind="error" message={error} /> : null}
    </View>
  );
}

export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.choices}>
        {options.map((option) => (
          <Choice
            key={option.value}
            role="radio"
            label={option.label}
            selected={option.value === value}
            onPress={() => onChange(option.value)}
          />
        ))}
      </View>
    </View>
  );
}

/** Like ChoiceGroup, for several answers. */
export function CheckGroup({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  values: string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <View style={styles.field} accessibilityLabel={label}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.choices}>
        {options.map((option) => {
          const checked = values.includes(option.value);
          return (
            <Choice
              key={option.value}
              role="checkbox"
              label={option.label}
              selected={checked}
              onPress={() =>
                onChange(
                  checked
                    ? values.filter((value) => value !== option.value)
                    : [...values, option.value],
                )
              }
            />
          );
        })}
      </View>
    </View>
  );
}

/** A square with a short text, such as an initial or a jersey number. */
export function Badge({ text, highlight }: { text: string; highlight?: boolean }) {
  const colors = useColors();
  const { fontScale } = useWindowDimensions();
  const side = size.touch * Math.min(Math.max(fontScale, 1), captureFontLimit);
  return (
    <View
      style={[
        styles.badge,
        { width: side, height: side, backgroundColor: highlight ? colors.primary : colors.raised },
      ]}
    >
      <AppText
        variant="heading"
        maxFontSizeMultiplier={captureFontLimit}
        style={highlight ? { color: colors.onPrimary } : null}
      >
        {text}
      </AppText>
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  onPress,
  leading,
  trailing,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  leading?: ReactNode;
  /** A button of its own, beside the part of the row that opens. */
  trailing?: ReactNode;
}) {
  const colors = useColors();
  const skin = { backgroundColor: colors.surface, borderColor: colors.divider };
  const content = (
    <>
      {leading}
      <View style={styles.flex}>
        <AppText variant="label">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" muted>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {onPress && !trailing ? <ChevronRight size={size.icon} color={colors.textMuted} /> : null}
    </>
  );
  if (trailing) {
    return (
      <View style={[styles.row, skin]}>
        <Pressable
          accessibilityRole={onPress ? 'button' : undefined}
          accessible
          disabled={!onPress}
          onPress={onPress}
          style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
        >
          {content}
        </Pressable>
        {trailing}
      </View>
    );
  }
  // A row without action is plain content, so it is not announced as disabled.
  if (!onPress) return <View style={[styles.row, skin]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, skin, pressed && { backgroundColor: colors.raised }]}
    >
      {content}
    </Pressable>
  );
}

const noticeIcons = { error: CircleAlert, warning: TriangleAlert, success: CircleCheck };

export function Notice({ kind, message }: { kind: keyof typeof noticeIcons; message?: string }) {
  const colors = useColors();
  if (!message) return null;
  const Icon = noticeIcons[kind];
  const color = kind === 'warning' ? colors.onWarning : colors[kind];
  const fill = kind === 'warning' ? colors.warningFill : colors.surface;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: fill, borderColor: color }]}
    >
      <Icon size={size.icon} color={color} />
      <AppText style={[styles.flex, { color }]}>{message}</AppText>
    </View>
  );
}

/** Blocks in the shape of what is coming. They pulse unless motion is reduced. */
export function Skeleton({ rows = 4 }: { rows?: number }) {
  const colors = useColors();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let gone = false;
    const step = (toValue: number) =>
      Animated.timing(opacity, { toValue, duration: motion.pulse, useNativeDriver: true });
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced || gone) return;
      loop = Animated.loop(Animated.sequence([step(0.4), step(1)]));
      loop.start();
    });
    return () => {
      gone = true;
      loop?.stop();
    };
  }, [opacity]);
  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t.common.loading}
      style={[styles.section, { opacity }]}
    >
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={[styles.bone, { backgroundColor: colors.raised }]} />
      ))}
    </Animated.View>
  );
}

/** Loading and error states of a screen; renders the children once there is data. */
export function Loaded<T>({
  data,
  error,
  reload,
  children,
}: {
  data: T | undefined;
  error: string | undefined;
  reload: () => void;
  children: (data: T) => ReactNode;
}) {
  return (
    <>
      {error ? (
        <View style={styles.section}>
          <Notice kind="error" message={error} />
          <Button kind="secondary" label={t.common.retry} onPress={reload} />
        </View>
      ) : null}
      {data !== undefined ? <FadeIn>{children(data)}</FadeIn> : error ? null : <Skeleton />}
    </>
  );
}

/** What just loaded appears softly. With "reduce motion" it is simply there. */
function FadeIn({ children }: { children: ReactNode }) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) =>
      Animated.timing(opacity, {
        toValue: 1,
        duration: reduced ? 0 : motion.base,
        useNativeDriver: true,
      }).start(),
    );
  }, [opacity]);
  return <Animated.View style={[styles.loaded, { opacity }]}>{children}</Animated.View>;
}

export function Empty({
  message,
  action,
}: {
  message: string;
  /** The way out, when the screen offers no other button for it. */
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.section}>
      <AppText muted style={styles.empty}>
        {message}
      </AppText>
      {action ? <Button kind="secondary" {...action} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    padding: space.lg,
    gap: space.xl,
    width: '100%',
    maxWidth: size.contentMax,
    alignSelf: 'center',
  },
  section: { gap: space.sm },
  loaded: { gap: space.xl },
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  disclosure: {
    minHeight: size.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  disclosed: { gap: space.sm, padding: space.md },
  badge: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.control },
  folded: { display: 'none' },
  chips: { gap: space.sm },
  rowMain: { flex: 1, minHeight: size.touch, flexDirection: 'row', alignItems: 'center', gap: space.md },
  bone: { height: size.row, borderRadius: radius.card },
  button: {
    minHeight: size.control,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  pressed: { opacity: 0.7 },
  confirm: { gap: space.sm },
  field: { gap: space.xs },
  input: {
    ...type.body,
    minHeight: size.control,
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: space.md,
  },
  inputError: { borderWidth: 2 },
  inputSecret: { paddingRight: size.touch },
  reveal: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: {
    minHeight: size.touch,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  row: {
    minHeight: size.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.control,
    borderWidth: 1,
  },
  empty: { paddingVertical: space.lg, textAlign: 'center' },
});
