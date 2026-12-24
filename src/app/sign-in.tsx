import { useState } from 'react';
import { AppText, Button, Field, Notice, Screen, Section } from '@/components/ui';
import { t } from '@/i18n/es';
import { useAction } from '@/lib/hooks';
import { isConfigured, supabase } from '@/lib/supabase';
import { isEmail } from '@/lib/validation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View } from 'react-native';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [invalid, setInvalid] = useState<string>();
  const { run, busy, error } = useAction();
  const insets = useSafeAreaInsets();

  const sendCode = () => {
    if (!isEmail(email)) return setInvalid(t.auth.invalidEmail);
    setInvalid(undefined);
    void run(async () => {
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim() });
      if (error) throw error;
      setSent(true);
    });
  };

  const verify = () =>
    void run(async () => {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: 'email',
      });
      if (error) throw error;
    });

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Screen>
        <Section>
          <AppText variant="title">{t.auth.title}</AppText>
          <AppText muted>{t.auth.subtitle}</AppText>
        </Section>
        {isConfigured ? null : <Notice kind="warning" message={t.common.notConfigured} />}
        <Section>
          {sent ? (
            <>
              <AppText muted>{email.trim()}</AppText>
              <Field
                label={t.auth.code}
                value={code}
                onChangeText={setCode}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                onSubmitEditing={verify}
              />
              <Notice kind="error" message={error} />
              <Button label={t.auth.verify} busy={busy} onPress={verify} />
              <Button
                kind="secondary"
                label={t.auth.changeEmail}
                onPress={() => {
                  setSent(false);
                  setCode('');
                }}
              />
            </>
          ) : (
            <>
              <Field
                label={t.auth.email}
                value={email}
                onChangeText={setEmail}
                error={invalid}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                onSubmitEditing={sendCode}
              />
              <Notice kind="error" message={error} />
              <Button label={t.auth.sendCode} busy={busy} onPress={sendCode} />
            </>
          )}
        </Section>
      </Screen>
    </View>
  );
}
