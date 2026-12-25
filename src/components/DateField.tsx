// Date or time, with the system picker on phones and plain text on the web.
import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { AppText, Button, Field } from '@/components/ui';
import { t } from '@/i18n/es';
import { formatDay } from '@/lib/validation';
import { colors, space } from '@/theme';

const two = (value: number) => String(value).padStart(2, '0');

/** Values are 'YYYY-MM-DD' or 'HH:MM', without time zone. */
function toDate(value: string | null, mode: 'date' | 'time') {
  if (!value) {
    const now = new Date();
    if (mode === 'time') now.setHours(18, 0, 0, 0);
    return now;
  }
  const [a, b, c] = value.split(/[-:]/).map(Number);
  return mode === 'date' ? new Date(a!, b! - 1, c!, 12) : new Date(2000, 0, 1, a!, b!);
}

const fromDate = (date: Date, mode: 'date' | 'time') =>
  mode === 'date'
    ? `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
    : `${two(date.getHours())}:${two(date.getMinutes())}`;

export function DateField({
  label,
  mode,
  value,
  onChange,
  clearLabel,
}: {
  label: string;
  mode: 'date' | 'time';
  value: string | null;
  onChange: (value: string | null) => void;
  /** When given, the value is optional and can be removed. */
  clearLabel?: string;
}) {
  const [open, setOpen] = useState(false);

  if (Platform.OS === 'web') {
    return (
      <Field
        label={label}
        value={value ?? ''}
        placeholder={mode === 'date' ? 'AAAA-MM-DD' : 'HH:MM'}
        onChangeText={(text) => onChange(text || null)}
      />
    );
  }

  const picker = (
    <DateTimePicker
      value={toDate(value, mode)}
      mode={mode}
      is24Hour
      locale="es-MX"
      accentColor={colors.primary}
      themeVariant="light"
      onValueChange={(_event, date) => {
        setOpen(false);
        onChange(fromDate(date, mode));
      }}
      onDismiss={() => setOpen(false)}
    />
  );
  const shown = value && mode === 'date' ? formatDay(value) : value;

  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="label">{label}</AppText>
      {Platform.OS === 'ios' && value ? (
        // The compact iOS picker is itself the button that shows the value.
        <View style={{ alignItems: 'flex-start' }} accessibilityLabel={label}>
          {picker}
        </View>
      ) : (
        <Button
          kind="secondary"
          label={shown ?? `${t.common.choose} ${label.toLowerCase()}`}
          onPress={() => {
            // iOS has no dialog: set a value and let the compact picker edit it.
            if (Platform.OS === 'ios') onChange(fromDate(toDate(value, mode), mode));
            else setOpen(true);
          }}
        />
      )}
      {open && Platform.OS === 'android' ? picker : null}
      {clearLabel && value ? (
        <Button kind="secondary" label={clearLabel} onPress={() => onChange(null)} />
      ) : null}
    </View>
  );
}
