import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Card, Field, Notice, Screen } from '@/components/ui';
import { acceptCode } from '@/features/api';
import { t } from '@/i18n/es';
import { useAction } from '@/lib/hooks';

export default function Join() {
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState<string>();
  const { run, busy, error } = useAction();

  const submit = () => {
    if (code.trim().length !== 10) return setInvalid(t.leagues.invalidCode);
    setInvalid(undefined);
    void run(async () => {
      const id = await acceptCode(code.trim());
      router.replace(`/league/${id}`);
    });
  };

  return (
    <Screen>
      <Card padded>
      <Field
        label={t.leagues.code}
        value={code}
        onChangeText={setCode}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={10}
        error={invalid}
        onSubmitEditing={submit}
      />
      </Card>
      <Notice kind="error" message={error} />
      <Button label={t.leagues.join} busy={busy} onPress={submit} />
    </Screen>
  );
}
