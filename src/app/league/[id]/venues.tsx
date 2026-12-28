import { useLocalSearchParams } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Panel } from '@/components/Panel';
import { RemovableRow } from '@/components/RemovableRow';
import {
  Button,
  Empty,
  Field,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import { useToast } from '@/components/Toast';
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
  const [adding, setAdding] = useState(false);
  const toast = useToast();

  return (
    <Screen onRefresh={query.reload}>
      <Loaded {...query}>
        {({ league, venues }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          const submit = () => {
            if (!name.trim()) return setInvalid(t.venues.invalid);
            setInvalid(undefined);
            void run(async () => {
              await createVenue(id, name.trim());
              setName('');
              setAdding(false);
              await query.reload();
              toast(t.common.added(name.trim()));
            });
          };
          return (
            <>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              <Notice kind="error" message={error} />
              <Section>
                {venues.length === 0 ? <Empty message={t.venues.empty} /> : null}
                {venues.map((venue) =>
                  canEdit ? (
                    <RemovableRow
                      key={venue.id}
                      title={venue.name}
                      icon={Trash2}
                      action={t.venues.removeLabel(venue.name)}
                      warning={t.account.deleteWarning}
                      busy={busy}
                      onRemove={() =>
                        void run(async () => {
                          await deleteVenue(venue.id);
                          await query.reload();
                        })
                      }
                    />
                  ) : (
                    <ListRow key={venue.id} title={venue.name} />
                  ),
                )}
              </Section>
              {canEdit ? (
                <>
                  <Button label={t.venues.add} onPress={() => setAdding(true)} />
                  <Panel visible={adding} title={t.venues.add} onClose={() => setAdding(false)}>
                  <Field
                    label={t.venues.name}
                    placeholder={t.venues.placeholder}
                    value={name}
                    onChangeText={setName}
                    maxLength={80}
                    error={invalid}
                    onSubmitEditing={submit}
                  />
                  <Notice kind="error" message={error} />
                  <Button label={t.common.add} busy={busy} onPress={submit} />
                  </Panel>
                </>
              ) : null}
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}
