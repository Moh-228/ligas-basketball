import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share } from 'react-native';
import {
  AppText,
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
    <Screen>
      <Loaded {...query}>
        {({ league, scorers, invitations }) => (
          <>
            {league.writable ? (
              <Section title={t.scorers.invite}>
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
              </Section>
            ) : (
              <Notice kind="warning" message={t.common.readOnly} />
            )}
            <Notice kind="error" message={error} />
            <Section title={t.scorers.members}>
              {scorers.length === 0 ? <Empty message={t.scorers.empty} /> : null}
              {scorers.map((scorer) => (
                <Section key={scorer.user_id}>
                  <ListRow
                    title={scorer.profiles?.display_name || t.scorers.noName}
                    subtitle={scorer.status === 'revoked' ? t.scorers.revoked : t.leagues.scorer}
                  />
                  {scorer.status === 'active' ? (
                    <ConfirmButton
                      label={t.scorers.revoke}
                      warning={t.scorers.revokeWarning}
                      busy={busy}
                      onConfirm={() => change(() => revokeScorer(id, scorer.user_id))}
                    />
                  ) : null}
                </Section>
              ))}
            </Section>
            {invitations.length > 0 ? (
              <Section title={t.scorers.pending}>
                {invitations.map((invitation) => (
                  <Section key={invitation.id}>
                    <ListRow
                      title={invitation.email ?? t.scorers.anyEmail}
                      subtitle={`${t.scorers.expires} ${formatDate(invitation.expires_at)}`}
                    />
                    <Button
                      kind="secondary"
                      label={t.scorers.remove}
                      onPress={() => change(() => deleteInvitation(invitation.id))}
                    />
                  </Section>
                ))}
              </Section>
            ) : null}
          </>
        )}
      </Loaded>
    </Screen>
  );
}
