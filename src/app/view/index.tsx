import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Button, Field, ListRow, Screen, Section } from '@/components/ui';
import { t } from '@/i18n/es';
import { followedLeagues } from '@/lib/followed';
import { isSlug, slugify } from '@/lib/validation';

export default function ViewLeague() {
  const [link, setLink] = useState('');
  const [invalid, setInvalid] = useState<string>();
  const [followed, setFollowed] = useState(followedLeagues);
  useFocusEffect(useCallback(() => setFollowed(followedLeagues()), []));

  const submit = () => {
    // Forgives capitals and spaces.
    const slug = slugify(link);
    if (!isSlug(slug)) return setInvalid(t.view.invalid);
    setInvalid(undefined);
    router.push(`/view/${slug}`);
  };

  return (
    <Screen>
      <Section>
        <Field
          label={t.view.link}
          help={t.view.linkHelp}
          value={link}
          onChangeText={setLink}
          error={invalid}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={60}
          onSubmitEditing={submit}
        />
        <Button label={t.view.open} onPress={submit} />
      </Section>
      {followed.length > 0 ? (
        <Section title={t.view.followed}>
          {followed.map((league) => (
            <ListRow
              key={league.slug}
              title={league.name}
              subtitle={league.slug}
              onPress={() => router.push(`/view/${league.slug}`)}
            />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
