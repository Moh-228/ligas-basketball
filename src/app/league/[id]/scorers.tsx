import { useLocalSearchParams } from 'expo-router';
import { Trash2, UserMinus } from 'lucide-react-native';
import { useState } from 'react';
import { Share } from 'react-native';
import { Panel } from '@/components/Panel';
import { RemovableRow } from '@/components/RemovableRow';
import {
  AppText,
  Button,
  Empty,
  Field,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import {
  createInvitation,
  deleteInvitation,
  getLeague,
  listInvitations,
  listMembers,
  revokeScorer,
} from '@/features/api';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { formatDate, isEmail } from '@/lib/validation';

export default function Scorers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(
    () =>
      Promise.all([getLeague(id), listMembers(id), listInvitations(id)]).then(
        ([league, members, invitations]) => ({
          league,
          scorers: members.filter((member) => member.role === 'scorer'),
          invitations,
        }),
      ),
    id,
  );
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState<string>();
  const [code, setCode] = useState<string>();
  const { run, busy, error } = useAction();
  const [inviting, setInviting] = useState(false);

  const invite = () => {
    if (email.trim() && !isEmail(email)) return setInvalid(t.auth.invalidEmail);
    setInvalid(undefined);
    void run(async () => {
      setCode(await createInvitation(id, email));
      setEmail('');
      await query.reload();
    });
  };

  const change = (action: () => Promise<void>) =>
    void run(async () => {
      await action();
      await query.reload();
    });

  return (
    <Screen onRefresh={query.reload}>
      <Loaded {...query}>
        {({ league, scorers, invitations }) => (
          <>
            {league.writable ? (
              <>
                <Button label={t.scorers.invite} onPress={() => setInviting(true)} />
                <Panel visible={inviting} title={t.scorers.invite} onClose={() => setInviting(false)}>
                <Field
                  label={`${t.scorers.email} (${t.common.optional})`}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  help={t.scorers.emailHelp}
                  error={invalid}
                />
                <Notice kind="error" message={error} />
                <Button label={t.scorers.createCode} busy={busy} onPress={invite} />
                {code ? (
                  <Section>
                    <AppText>{t.scorers.codeReady}</AppText>
                    <AppText variant="title" selectable>
                      {code}
                    </AppText>
                    <Button
                      kind="secondary"
                      label={t.scorers.share}
                      onPress={() =>
                        void run(async () => {
                          await Share.share({ message: t.scorers.shareMessage(code) });
                        })
                      }
                    />
                  </Section>
                ) : null}
                </Panel>
              </>
            ) : (
              <Notice kind="warning" message={t.common.readOnly} />
            )}
            <Notice kind="error" message={error} />
            <Section title={t.scorers.members}>
              {scorers.length === 0 ? <Empty message={t.scorers.empty} /> : null}
              {scorers.map((scorer) => {
                const name = scorer.profiles?.display_name || t.scorers.noName;
                return scorer.status === 'active' ? (
                  <RemovableRow
                    key={scorer.user_id}
                    title={name}
                    subtitle={t.leagues.scorer}
                    icon={UserMinus}
                    action={t.scorers.revoke}
                    warning={t.scorers.revokeWarning}
                    busy={busy}
                    onRemove={() => change(() => revokeScorer(id, scorer.user_id))}
                  />
                ) : (
                  <ListRow key={scorer.user_id} title={name} subtitle={t.scorers.revoked} />
                );
              })}
            </Section>
            {invitations.length > 0 ? (
              <Section title={t.scorers.pending}>
                {invitations.map((invitation) => (
                  // Cancelling an invitation takes nothing away, so it does not ask.
                  <RemovableRow
                    key={invitation.id}
                    title={invitation.email ?? t.scorers.anyEmail}
                    subtitle={`${t.scorers.expires} ${formatDate(invitation.expires_at)}`}
                    icon={Trash2}
                    action={t.scorers.remove}
                    onRemove={() => change(() => deleteInvitation(invitation.id))}
                  />
                ))}
              </Section>
            ) : null}
          </>
        )}
      </Loaded>
    </Screen>
  );
}
