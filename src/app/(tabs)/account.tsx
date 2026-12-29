import { router } from 'expo-router';
import { useState } from 'react';
import {
  AppText,
  Button,
  Card,
  ConfirmButton,
  Field,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import { useToast } from '@/components/Toast';
import {
  deleteAccount,
  deletionPreview,
  getDisplayName,
  listMembers,
  myAccount,
  setDisplayName,
  transferLeague,
} from '@/features/api';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { useOffline } from '@/lib/offline';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export default function Account() {
  const userId = useSession().session?.user.id ?? '';
  const [name, setName] = useState<string>();
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const profile = useLoad(() => getDisplayName(userId), userId);
  const preview = useLoad(async () => {
    const leagues = await deletionPreview();
    return Promise.all(
      leagues.map(async (league) => ({
        ...league,
        candidates: (await listMembers(league.organization_id)).filter(
          (member) => member.role === 'scorer' && member.status === 'active',
        ),
      })),
    );
  }, userId);
  const { run, busy, error } = useAction();
  // Its failure only hides the administration button.
  const account = useLoad(myAccount, userId);
  const unsent = useOffline().hasUnsent();

  return (
    <Screen title={t.account.title} tabbed>
      <Loaded {...profile}>
        {(current) => (
          <Card padded>
            <Field
              label={t.account.displayName}
              value={name ?? current}
              onChangeText={setName}
              maxLength={60}
            />
            <Button
              label={t.common.save}
              busy={busy}
              onPress={() =>
                void run(async () => {
                  await setDisplayName(userId, (name ?? current).trim());
                  toast(t.common.saved);
                })
              }
            />
          </Card>
        )}
      </Loaded>
      {unsent ? (
        <ConfirmButton
          label={t.account.signOut}
          warning={t.offline.signOutWarning}
          onConfirm={() => void supabase.auth.signOut()}
        />
      ) : (
        <Button
          kind="secondary"
          label={t.account.signOut}
          onPress={() => void supabase.auth.signOut()}
        />
      )}
      {account.data?.admin ? (
        <Button kind="secondary" label={t.admin.title} onPress={() => router.push('/admin')} />
      ) : null}
      <Button kind="secondary" label={t.privacy.title} onPress={() => router.push('/privacy')} />
      <Notice kind="error" message={error} />
      {deleting ? (
        <Section title={t.account.delete}>
          <AppText>{t.account.deleteIntro}</AppText>
          <Notice kind="warning" message={unsent ? t.offline.deleteWarning : undefined} />
          <Loaded {...preview}>
            {(leagues) => (
              <>
                {leagues.length > 0 ? <AppText>{t.account.organizing}</AppText> : null}
                {leagues.map((league) => (
                  <Section key={league.organization_id} title={league.name}>
                    <AppText>
                      {t.account.impact(league.teams, league.matches, league.scorers)}
                    </AppText>
                    {league.candidates.map((member) => {
                      const scorer = member.profiles?.display_name || t.scorers.noName;
                      return (
                        <ConfirmButton
                          key={member.user_id}
                          label={t.account.transferTo(scorer)}
                          warning={t.account.deleteWarning}
                          busy={busy}
                          onConfirm={() =>
                            void run(async () => {
                              await transferLeague(league.organization_id, member.user_id);
                              await preview.reload();
                              toast(t.common.saved);
                            })
                          }
                        />
                      );
                    })}
                  </Section>
                ))}
                <ConfirmButton
                  label={
                    leagues.length > 0 ? t.account.deleteConfirm : t.account.deleteConfirmOnly
                  }
                  warning={t.account.deleteWarning}
                  busy={busy}
                  onConfirm={() =>
                    void run(() => deleteAccount(leagues.map((l) => l.organization_id)))
                  }
                />
              </>
            )}
          </Loaded>
          <Button kind="secondary" label={t.common.cancel} onPress={() => setDeleting(false)} />
        </Section>
      ) : (
        <Button kind="secondary" label={t.account.delete} onPress={() => setDeleting(true)} />
      )}
    </Screen>
  );
}
