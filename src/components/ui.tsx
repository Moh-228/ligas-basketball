// Shared building blocks. Every screen is made of these.
import { ChevronRight, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '@/i18n/es';
import { colors, radius, size, space, type } from '@/theme';

type TextVariant = keyof typeof type;

export function AppText({
  variant = 'body',
  muted,
  style,
  ...props
}: TextProps & { variant?: TextVariant; muted?: boolean }) {
  const isHeader = variant === 'title' || variant === 'heading';
  return (
    <Text
      accessibilityRole={isHeader ? 'header' : undefined}
      {...props}
      style={[type[variant], { color: muted ? colors.textMuted : colors.text }, style]}
    />
  );
}

export function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.flex}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
  const textColor = kind === 'secondary' ? colors.primary : colors.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[kind], (pressed || busy) && styles.pressed]}
    >
      {busy ? <ActivityIndicator color={textColor} /> : null}
      <AppText variant="label" style={{ color: textColor, textAlign: 'center' }}>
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
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? help}
        placeholderTextColor={colors.textMuted}
        {...props}
        style={[styles.input, error ? styles.inputError : null]}
      />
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
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                styles.choice,
                selected && styles.choiceSelected,
                pressed && styles.pressed,
              ]}
            >
              <AppText variant="label" style={selected ? { color: colors.onPrimary } : null}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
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
            <Pressable
              key={option.value}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              onPress={() =>
                onChange(
                  checked
                    ? values.filter((value) => value !== option.value)
                    : [...values, option.value],
                )
              }
              style={({ pressed }) => [
                styles.choice,
                checked && styles.choiceSelected,
                pressed && styles.pressed,
              ]}
            >
              <AppText variant="label" style={checked ? { color: colors.onPrimary } : null}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  onPress,
  leading,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  leading?: ReactNode;
}) {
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
      {onPress ? <ChevronRight size={size.icon} color={colors.textMuted} /> : null}
    </>
  );
  // A row without action is plain content, so it is not announced as disabled.
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

const noticeStyles = {
  error: { icon: CircleAlert, color: colors.error, fill: colors.surface },
  warning: { icon: TriangleAlert, color: colors.onWarning, fill: colors.warningFill },
  success: { icon: CircleCheck, color: colors.success, fill: colors.surface },
};

export function Notice({ kind, message }: { kind: keyof typeof noticeStyles; message?: string }) {
  if (!message) return null;
  const { icon: Icon, color, fill } = noticeStyles[kind];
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
      {data !== undefined ? (
        children(data)
      ) : error ? null : (
        <ActivityIndicator size="large" color={colors.primary} accessibilityLabel={t.common.loading} />
      )}
    </>
  );
}

export function Empty({ message }: { message: string }) {
  return (
    <AppText muted style={styles.empty}>
      {message}
    </AppText>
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
  button: {
    minHeight: size.control,
    borderRadius: radius.control,
    borderWidth: 2,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderColor: colors.primary },
  danger: { backgroundColor: colors.error, borderColor: colors.error },
  pressed: { opacity: 0.7 },
  confirm: { gap: space.sm },
  field: { gap: space.xs },
  input: {
    ...type.body,
    minHeight: size.control,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: space.md,
  },
  inputError: { borderColor: colors.error, borderWidth: 2 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: {
    minHeight: size.touch,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  choiceSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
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
