import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Panel } from '@/components/Panel';
import { Button, Empty, Field, ListRow, Loaded, Notice, Screen, Section } from '@/components/ui';
import { useToast } from '@/components/Toast';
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
  const [adding, setAdding] = useState(false);
  const toast = useToast();

  const submit = () => {
    if (!name.trim()) return setInvalid(t.categories.invalid);
    setInvalid(undefined);
    void run(async () => {
      await createCategory(id, name.trim());
      setName('');
      setAdding(false);
      await query.reload();
      toast(t.common.added(name.trim()));
    });
  };

  return (
    <Screen onRefresh={query.reload}>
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
              <>
                <Button label={t.categories.add} onPress={() => setAdding(true)} />
                <Panel visible={adding} title={t.categories.add} onClose={() => setAdding(false)}>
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
                </Panel>
              </>
            ) : null}
          </>
        )}
      </Loaded>
    </Screen>
  );
}
