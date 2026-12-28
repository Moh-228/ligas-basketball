import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Card, ChoiceGroup, Field, Notice, Screen } from '@/components/ui';
import { createCompetition } from '@/features/api';
import type { CompetitionKind, Modality } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction } from '@/lib/hooks';

export default function NewCompetition() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CompetitionKind>('league');
  const [modality, setModality] = useState<Modality>('5x5');
  const [invalid, setInvalid] = useState<string>();
  const { run, busy, error } = useAction();
  const toast = useToast();

  const submit = () => {
    if (!name.trim()) return setInvalid(t.competition.invalidName);
    setInvalid(undefined);
    void run(async () => {
      await createCompetition(id, name.trim(), kind, modality);
      toast(t.common.created);
      router.back();
    });
  };

  return (
    <Screen>
      <Card padded>
      <Field
        label={t.competition.name}
        value={name}
        onChangeText={setName}
        maxLength={120}
        error={invalid}
      />
      <ChoiceGroup
        label={t.competition.kind}
        value={kind}
        onChange={setKind}
        options={[
          { value: 'league', label: t.competition.kinds.league },
          { value: 'tournament', label: t.competition.kinds.tournament },
        ]}
      />
      <ChoiceGroup
        label={t.competition.modality}
        value={modality}
        onChange={setModality}
        options={[
          { value: '5x5', label: '5x5' },
          { value: '3x3', label: '3x3' },
        ]}
      />
      </Card>
      <Notice kind="error" message={error} />
      <Button label={t.competition.create} busy={busy} onPress={submit} />
    </Screen>
  );
}
