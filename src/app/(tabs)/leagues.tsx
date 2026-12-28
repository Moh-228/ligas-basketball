import { router } from 'expo-router';
import { View } from 'react-native';
import {
  AppText,
  Badge,
  Button,
  Card,
  Empty,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import { useToast } from '@/components/Toast';
import { acceptInvitation, myInvitations, myLeagues } from '@/features/api';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { formatDate } from '@/lib/validation';
import { space } from '@/theme';

export default function Leagues() {
  const query = useLoad(
    () => Promise.all([myLeagues(), myInvitations()]).then(([leagues, invitations]) => ({
      leagues,
      invitations,
    })),
    'leagues',
  );
  const { run, busy, error } = useAction();
  const toast = useToast();
  // Accepting is the main action while there is something to accept.
  const invited = (query.data?.invitations.length ?? 0) > 0;
  return (
    <Screen title={t.leagues.title} tabbed onRefresh={query.reload}>
      <Loaded {...query}>
        {({ leagues, invitations }) => (
          <>
            {invitations.length > 0 ? (
              <Section title={t.leagues.invitations}>
                <Notice kind="error" message={error} />
                {invitations.map((invitation) => (
                  <Card key={invitation.invitation_id}>
                    <View style={{ gap: space.sm, padding: space.md }}>
                    <AppText variant="label">{invitation.league_name}</AppText>
                    <AppText variant="caption" muted>
                      {`${t.scorers.expires} ${formatDate(invitation.expires_at)}`}
                    </AppText>
                    <Button
                      label={t.leagues.accept}
                      busy={busy}
                      onPress={() =>
                        void run(async () => {
                          await acceptInvitation(invitation.invitation_id);
                          await query.reload();
                          toast(t.common.added(invitation.league_name));
                        })
                      }
                    />
                    </View>
                  </Card>
                ))}
              </Section>
            ) : null}
            <Section>
              {leagues.length === 0 ? <Empty message={t.leagues.empty} /> : null}
              {leagues.map((league) => (
                <ListRow
                  key={league.organization_id}
                  leading={<Badge text={league.name.trim().charAt(0).toUpperCase()} />}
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
        <Button
          kind={invited ? 'secondary' : 'primary'}
          label={t.leagues.create}
          onPress={() => router.push('/create-league')}
        />
        <Button kind="secondary" label={t.leagues.join} onPress={() => router.push('/join')} />
        <Button kind="secondary" label={t.view.title} onPress={() => router.push('/view')} />
      </Section>
    </Screen>
  );
}
