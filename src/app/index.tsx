import { router } from 'expo-router';
import { Button, Empty, ListRow, Loaded, Notice, Screen, Section } from '@/components/ui';
import { acceptInvitation, myInvitations, myLeagues } from '@/features/api';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { formatDate } from '@/lib/validation';

export default function Leagues() {
  const query = useLoad(
    () => Promise.all([myLeagues(), myInvitations()]).then(([leagues, invitations]) => ({
      leagues,
      invitations,
    })),
    'leagues',
  );
  const { run, busy, error } = useAction();

  return (
    <Screen>
      <Loaded {...query}>
        {({ leagues, invitations }) => (
          <>
            {invitations.length > 0 ? (
              <Section title={t.leagues.invitations}>
                <Notice kind="error" message={error} />
                {invitations.map((invitation) => (
                  <Section key={invitation.invitation_id}>
                    <ListRow
                      title={invitation.league_name}
                      subtitle={`${t.scorers.expires} ${formatDate(invitation.expires_at)}`}
                    />
                    <Button
                      label={t.leagues.accept}
                      busy={busy}
                      onPress={() =>
                        void run(async () => {
                          await acceptInvitation(invitation.invitation_id);
                          await query.reload();
                        })
                      }
                    />
                  </Section>
                ))}
              </Section>
            ) : null}
            <Section>
              {leagues.length === 0 ? <Empty message={t.leagues.empty} /> : null}
              {leagues.map((league) => (
                <ListRow
                  key={league.organization_id}
                  title={league.name}
                  subtitle={[
                    league.role === 'organizer' ? t.leagues.organizer : t.leagues.scorer,
                    league.writable ? '' : t.leagues.readOnlyTag,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  onPress={() => router.push(`/league/${league.organization_id}`)}
                />
              ))}
            </Section>
          </>
        )}
      </Loaded>
      <Section>
        <Button label={t.leagues.create} onPress={() => router.push('/create-league')} />
        <Button kind="secondary" label={t.leagues.join} onPress={() => router.push('/join')} />
        <Button kind="secondary" label={t.leagues.account} onPress={() => router.push('/account')} />
      </Section>
    </Screen>
  );
}
