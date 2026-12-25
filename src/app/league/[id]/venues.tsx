import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Button,
  ConfirmButton,
  Empty,
  Field,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import { createVenue, deleteVenue, getLeague, listVenues } from '@/features/api';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';

export default function Venues() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const [league, venues] = await Promise.all([getLeague(id), listVenues(id)]);
    return { league, venues };
  }, id);
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState<string>();
  const { run, busy, error } = useAction();

  return (
    <Screen>
      <Loaded {...query}>
        {({ league, venues }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          const submit = () => {
            if (!name.trim()) return setInvalid(t.venues.invalid);
            setInvalid(undefined);
            void run(async () => {
              await createVenue(id, name.trim());
              setName('');
              await query.reload();
            });
          };
          return (
            <>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              <Notice kind="error" message={error} />
              <Section>
                {venues.length === 0 ? <Empty message={t.venues.empty} /> : null}
                {venues.map((venue) => (
                  <Section key={venue.id}>
                    <ListRow title={venue.name} />
                    {canEdit ? (
                      <ConfirmButton
                        label={t.venues.removeLabel(venue.name)}
                        warning={t.account.deleteWarning}
                        busy={busy}
                        onConfirm={() =>
                          void run(async () => {
                            await deleteVenue(venue.id);
                            await query.reload();
                          })
                        }
                      />
                    ) : null}
                  </Section>
                ))}
              </Section>
              {canEdit ? (
                <Section>
                  <Field
                    label={t.venues.name}
                    placeholder={t.venues.placeholder}
                    value={name}
                    onChangeText={setName}
                    maxLength={80}
                    error={invalid}
                    onSubmitEditing={submit}
                  />
                  <Button label={t.common.add} busy={busy} onPress={submit} />
                </Section>
              ) : null}
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}
