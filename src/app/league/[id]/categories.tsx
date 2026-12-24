import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Empty, Field, ListRow, Loaded, Notice, Screen, Section } from '@/components/ui';
import { createCategory, getLeague, listCategories } from '@/features/api';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';

export default function Categories() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(
    () =>
      Promise.all([getLeague(id), listCategories(id)]).then(([league, categories]) => ({
        league,
        categories,
      })),
    id,
  );
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState<string>();
  const { run, busy, error } = useAction();

  const submit = () => {
    if (!name.trim()) return setInvalid(t.categories.invalid);
    setInvalid(undefined);
    void run(async () => {
      await createCategory(id, name.trim());
      setName('');
      await query.reload();
    });
  };

  return (
    <Screen>
      <Loaded {...query}>
        {({ league, categories }) => (
          <>
            <Section>
              {categories.length === 0 ? <Empty message={t.categories.empty} /> : null}
              {categories.map((category) => (
                <ListRow key={category.id} title={category.name} />
              ))}
            </Section>
            {league.role === 'organizer' && league.writable ? (
              <Section>
                <Field
                  label={t.categories.name}
                  placeholder={t.categories.placeholder}
                  value={name}
                  onChangeText={setName}
                  maxLength={60}
                  error={invalid}
                  onSubmitEditing={submit}
                />
                <Notice kind="error" message={error} />
                <Button label={t.common.add} busy={busy} onPress={submit} />
              </Section>
            ) : null}
          </>
        )}
      </Loaded>
    </Screen>
  );
}
