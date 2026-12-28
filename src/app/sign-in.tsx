import { router } from 'expo-router';
import { useState } from 'react';
import { AppText, Button, Card, Field, Notice, Screen, Section } from '@/components/ui';
import { t } from '@/i18n/es';
import { useAction } from '@/lib/hooks';
import { isConfigured, supabase } from '@/lib/supabase';
import { isEmail, isReviewEmail } from '@/lib/validation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View } from 'react-native';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [invalid, setInvalid] = useState<string>();
  const { run, busy, error } = useAction();
  const insets = useSafeAreaInsets();
  // Store reviewers cannot receive the email code, so their account has a password.
  const reviewer = isReviewEmail(email);

  const sendCode = () => {
    if (!isEmail(email)) return setInvalid(t.auth.invalidEmail);
    setInvalid(undefined);
    if (reviewer) return setSent(true);
    void run(async () => {
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim() });
      if (error) throw error;
      setSent(true);
    });
  };

  const verify = () =>
    void run(async () => {
      const { error } = reviewer
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password: code })
        : await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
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
        <Card padded>
          {sent ? (
            <>
              <AppText muted>{email.trim()}</AppText>
              <Field
                label={reviewer ? t.auth.password : t.auth.code}
                value={code}
                onChangeText={setCode}
                secureTextEntry={reviewer}
                autoCapitalize="none"
                keyboardType={reviewer ? 'default' : 'number-pad'}
                autoComplete={reviewer ? 'current-password' : 'one-time-code'}
                textContentType={reviewer ? 'password' : 'oneTimeCode'}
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
        </Card>
        <Button kind="secondary" label={t.view.title} onPress={() => router.push('/view')} />
        <Button kind="secondary" label={t.privacy.title} onPress={() => router.push('/privacy')} />
      </Screen>
    </View>
  );
}
