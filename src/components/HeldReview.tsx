// The organizer decides about captures that did not count.
import { useConfirmable } from '@/components/Confirmable';
import { AppText, Card, ConfirmButton, Notice, Section } from '@/components/ui';
import { resolveHeld } from '@/features/api';
import type { HeldVersion, Match } from '@/features/types';
import { t } from '@/i18n/es';
import { deviceId } from '@/lib/device';

export function HeldReview({
  match,
  held,
  writable,
  reload,
}: {
  match: Match;
  held: HeldVersion[];
  writable: boolean;
  reload: () => Promise<void>;
}) {
  const { attempt, busy, error, warning } = useConfirmable();
  const score = (home: number, away: number) =>
    `${match.home_name} ${home} – ${away} ${match.away_name}`;
  const decide = (from: string, useIt: boolean) => () =>
    void attempt(async (confirmed) => {
      await resolveHeld(match.match_id, from, useIt, deviceId(), confirmed);
      await reload();
    });

  return (
    <Section title={t.held.title}>
      <AppText muted>{t.held.help}</AppText>
      <AppText>{t.held.current(score(match.home_score ?? 0, match.away_score ?? 0))}</AppText>
      {held.map((version) => (
        <Card padded key={version.device_id}>
          <AppText variant="label">
            {t.held.from(version.holder || t.scorers.noName, version.captures)}
          </AppText>
          <AppText>{t.held.version(score(version.home_score, version.away_score))}</AppText>
          {writable && match.status !== 'forfeit' ? (
            <ConfirmButton
              label={t.held.use}
              warning={t.held.useWarning}
              busy={busy}
              onConfirm={decide(version.device_id, true)}
            />
          ) : null}
          {writable ? (
            <ConfirmButton
              label={t.held.discard}
              warning={t.held.discardWarning}
              busy={busy}
              onConfirm={decide(version.device_id, false)}
            />
          ) : null}
        </Card>
      ))}
      {warning}
      <Notice kind="error" message={error} />
    </Section>
  );
}
