// The organizer decides about captures that did not count.
import { AppText, ConfirmButton, Notice, Section } from '@/components/ui';
import { resolveHeld } from '@/features/api';
import type { HeldVersion, Match } from '@/features/types';
import { t } from '@/i18n/es';
import { deviceId } from '@/lib/device';
import { useAction } from '@/lib/hooks';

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
  const { run, busy, error } = useAction();
  const score = (home: number, away: number) =>
    `${match.home_name} ${home} – ${away} ${match.away_name}`;
  const decide = (from: string, useIt: boolean) => () =>
    void run(async () => {
      await resolveHeld(match.match_id, from, useIt, deviceId());
      await reload();
    });

  return (
    <Section title={t.held.title}>
      <AppText muted>{t.held.help}</AppText>
      <AppText>{t.held.current(score(match.home_score ?? 0, match.away_score ?? 0))}</AppText>
      {held.map((version) => (
        <Section key={version.device_id}>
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
        </Section>
      ))}
      <Notice kind="error" message={error} />
    </Section>
  );
}
