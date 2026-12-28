import { router } from 'expo-router';
import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { AppText, Button, Card, Field, Notice, Screen } from '@/components/ui';
import { createLeague } from '@/features/api';
import { t } from '@/i18n/es';
import { useAction } from '@/lib/hooks';
import { isSlug, slugify } from '@/lib/validation';

export default function CreateLeague() {
  const [name, setName] = useState('');
  // Follows the name until the user edits it.
  const [customSlug, setCustomSlug] = useState<string>();
  const [submitted, setSubmitted] = useState(false);
  const { run, busy, error } = useAction();
  const toast = useToast();
  const slug = customSlug ?? slugify(name);

  const submit = () => {
    setSubmitted(true);
    if (!name.trim() || !isSlug(slug)) return;
    void run(async () => {
      const id = await createLeague(name, slug);
      toast(t.common.created);
      router.replace(`/league/${id}`);
    });
  };

  return (
    <Screen>
      <AppText muted>{t.leagues.trialNote}</AppText>
      <Card padded>
      <Field
        label={t.leagues.name}
        value={name}
        onChangeText={setName}
        maxLength={120}
        error={submitted && !name.trim() ? t.leagues.invalidName : undefined}
      />
      <Field
        label={t.leagues.slug}
        value={slug}
        onChangeText={(value) => setCustomSlug(value.toLowerCase())}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={60}
        help={t.leagues.slugHelp}
        error={submitted && !isSlug(slug) ? t.leagues.invalidSlug : undefined}
      />
      </Card>
      <Notice kind="error" message={error} />
      <Button label={t.leagues.create} busy={busy} onPress={submit} />
    </Screen>
  );
}
