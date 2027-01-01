// Organizers and scorers: sign in, create an account, or set a new password.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';
import { AppText, Button, Card, Field, Notice, Screen, Section } from '@/components/ui';
import { t } from '@/i18n/es';
import { useAction } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { isConfigured, supabase } from '@/lib/supabase';
import { isEmail, minPassword } from '@/lib/validation';

type Mode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';
type Problems = Partial<Record<'name' | 'email' | 'password' | 'code', string>>;

const a = t.auth;

export default function SignIn() {
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  /** The reset code was accepted; it cannot be used twice. */
  const [codeAccepted, setCodeAccepted] = useState(false);
  const { run, busy, error } = useAction();
  const toast = useToast();
  const { session, account } = useSession();
  const address = email.trim();

  // Leaves once signed in. Not in the middle of a reset: the code signs in before
  // the new password is saved.
  useEffect(() => {
    if (!session || !account || mode === 'reset') return;
    if (router.canDismiss()) router.dismissAll();
    router.replace(account === 'ok' ? '/' : '/view');
  }, [session, account, mode]);

  const go = (next: Mode) => {
    setMode(next);
    setCode('');
    setPassword('');
    setProblems({});
    setCodeAccepted(false);
  };

  const check = (fields: (keyof Problems)[]) => {
    const found: Problems = {};
    if (fields.includes('name') && !name.trim()) found.name = a.missingName;
    if (fields.includes('email') && !isEmail(email)) found.email = a.invalidEmail;
    if (fields.includes('password')) {
      // An existing password is not judged, only a new one.
      if (mode === 'login') {
        if (!password) found.password = a.missingPassword;
      } else if (password.length < minPassword) found.password = a.shortPassword(minPassword);
    }
    if (fields.includes('code') && !code.trim() && !codeAccepted) found.code = a.missingCode;
    setProblems(found);
    return Object.keys(found).length === 0;
  };

  const sendSignUpCode = async () => {
    const { error } = await supabase.auth.resend({ type: 'signup', email: address });
    if (error) throw error;
  };

  const signIn = () => {
    if (!check(['email', 'password'])) return;
    void run(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email: address, password });
      if (!error) return;
      if (!/email not confirmed/i.test(error.message)) throw error;
      await sendSignUpCode();
      go('verify');
    });
  };

  const register = () => {
    if (!check(['name', 'email', 'password'])) return;
    void run(async () => {
      const { data, error } = await supabase.auth.signUp({
        email: address,
        password,
        options: { data: { display_name: name.trim() } },
      });
      if (error) throw error;
      // Supabase hides an existing account behind a user without identities.
      if (data.user?.identities?.length === 0) throw new Error('account exists');
      if (!data.session) go('verify');
    });
  };

  const resendButton = (send: () => Promise<void>) => (
    <Button
      kind="secondary"
      label={a.resend}
      onPress={() =>
        void run(async () => {
          await send();
          setCode('');
          toast(a.resent);
        })
      }
    />
  );

  const sendResetCode = async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(address);
    if (error) throw error;
  };

  const verify = () => {
    if (!check(['code'])) return;
    void run(async () => {
      const { error } = await supabase.auth.verifyOtp({
        email: address,
        token: code.trim(),
        type: 'email',
      });
      if (error) throw error;
    });
  };

  const sendReset = () => {
    if (!check(['email'])) return;
    void run(async () => {
      await sendResetCode();
      go('reset');
    });
  };

  const savePassword = () => {
    if (!check(['code', 'password'])) return;
    void run(async () => {
      if (!codeAccepted) {
        const { error } = await supabase.auth.verifyOtp({
          email: address,
          token: code.trim(),
          type: 'recovery',
        });
        if (error) throw error;
        setCodeAccepted(true);
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast(t.common.saved);
      setMode('login');
    });
  };

  const emailField = (onSubmit?: () => void) => (
    <Field
      label={a.email}
      value={email}
      onChangeText={setEmail}
      error={problems.email}
      keyboardType="email-address"
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="email"
      textContentType="emailAddress"
      onSubmitEditing={onSubmit}
    />
  );
  const passwordField = (isNew: boolean, label: string, onSubmit: () => void) => (
    <Field
      label={label}
      help={isNew ? a.passwordHelp(minPassword) : undefined}
      value={password}
      onChangeText={setPassword}
      error={problems.password}
      secureTextEntry
      autoCapitalize="none"
      autoComplete={isNew ? 'new-password' : 'current-password'}
      textContentType={isNew ? 'newPassword' : 'password'}
      onSubmitEditing={onSubmit}
    />
  );
  const codeField = (
    <Field
      label={a.code}
      value={code}
      onChangeText={setCode}
      error={problems.code}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
    />
  );
  const failure = <Notice kind="error" message={error} />;

  return (
    <Screen>
      <Section>
        <AppText variant="title">{a.title}</AppText>
        <AppText muted>{a.subtitle}</AppText>
      </Section>
      {isConfigured ? null : <Notice kind="warning" message={t.common.notConfigured} />}
      {mode === 'login' ? (
        <>
          <Card padded>
            {emailField()}
            {passwordField(false, a.password, signIn)}
            {failure}
            <Button label={a.signIn} busy={busy} onPress={signIn} />
          </Card>
          <Button kind="secondary" label={a.register} onPress={() => go('register')} />
          <Button kind="secondary" label={a.forgot} onPress={() => go('forgot')} />
          <AppText variant="caption" muted>
            {a.firstPassword}
          </AppText>
        </>
      ) : null}
      {mode === 'register' ? (
        <>
          <Card padded>
            <Field
              label={a.name}
              value={name}
              onChangeText={setName}
              error={problems.name}
              maxLength={60}
              autoComplete="name"
              textContentType="name"
            />
            {emailField()}
            {passwordField(true, a.password, register)}
            {failure}
            <Button label={a.register} busy={busy} onPress={register} />
            <AppText variant="caption" muted>
              {a.registerNote}
            </AppText>
          </Card>
          <Button kind="secondary" label={a.back} onPress={() => go('login')} />
          <Button kind="secondary" label={t.privacy.title} onPress={() => router.push('/privacy')} />
        </>
      ) : null}
      {mode === 'verify' ? (
        <>
          <Card padded>
            <AppText>{a.verifyHelp(address)}</AppText>
            {codeField}
            {failure}
            <Button label={a.verify} busy={busy} onPress={verify} />
            {resendButton(sendSignUpCode)}
          </Card>
          <Button kind="secondary" label={a.back} onPress={() => go('login')} />
        </>
      ) : null}
      {mode === 'forgot' ? (
        <>
          <Card padded>
            <AppText>{a.forgotHelp}</AppText>
            {emailField(sendReset)}
            {failure}
            <Button label={a.sendCode} busy={busy} onPress={sendReset} />
          </Card>
          <Button kind="secondary" label={a.back} onPress={() => go('login')} />
        </>
      ) : null}
      {mode === 'reset' ? (
        <>
          <Card padded>
            <AppText>{a.verifyHelp(address)}</AppText>
            {codeField}
            {passwordField(true, a.newPassword, savePassword)}
            {failure}
            <Button label={a.savePassword} busy={busy} onPress={savePassword} />
            {/* Once the code is accepted there is nothing to send again. */}
            {codeAccepted ? null : resendButton(sendResetCode)}
          </Card>
          <Button kind="secondary" label={a.back} onPress={() => go('login')} />
        </>
      ) : null}
    </Screen>
  );
}
