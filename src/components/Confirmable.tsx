// Changes the database stops until the person accepts what they do to the playoffs.
import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Notice } from '@/components/ui';
import { t } from '@/i18n/es';
import { playoffChanges, type PlayoffChange } from '@/lib/errors';
import { useAction } from '@/lib/hooks';
import { space } from '@/theme';

type Change = (confirmed: boolean) => Promise<void>;

export function useConfirmable() {
  const { run, busy, error } = useAction();
  const [stopped, setStopped] = useState<{ changes: PlayoffChange[]; change: Change }>();

  const attempt = (change: Change) => {
    setStopped(undefined);
    return run(async () => {
      try {
        await change(false);
      } catch (cause) {
        const changes = playoffChanges(cause);
        if (!changes) throw cause;
        setStopped({ changes, change });
      }
    });
  };
  const confirm = () =>
    run(async () => {
      await stopped!.change(true);
      setStopped(undefined);
    });

  /** Place it next to the button that made the change. */
  const warning = stopped ? (
    <View style={{ gap: space.sm }}>
      <Notice
        kind="warning"
        message={[t.playoffs.impactTitle, ...stopped.changes.map((c) => t.playoffs.impact[c])].join(
          '\n',
        )}
      />
      <Button kind="danger" label={t.playoffs.saveAnyway} busy={busy} onPress={() => void confirm()} />
      <Button kind="secondary" label={t.common.cancel} onPress={() => setStopped(undefined)} />
    </View>
  ) : null;

  return { attempt, busy, error, warning, clear: () => setStopped(undefined) };
}
