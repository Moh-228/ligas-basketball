// Every league, open to anyone. It is where the app starts without a session.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useToast } from '@/components/Toast';
import {
  AppText,
  Badge,
  Button,
  Card,
  ConfirmButton,
  Empty,
  Field,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import { deleteAccount, publicDirectory } from '@/features/api';
import { t } from '@/i18n/es';
import { followedLeagues } from '@/lib/followed';
import { useAction, useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const row = (slug: string, name: string, subtitle: string) => (
  <ListRow
    key={slug}
    leading={<Badge text={name.trim().charAt(0).toUpperCase()} />}
    title={name}
    subtitle={subtitle}
    onPress={() => router.push(`/view/${slug}`)}
  />
);

export default function Leagues() {
  const [search, setSearch] = useState('');
  const [followed, setFollowed] = useState(followedLeagues);
  useFocusEffect(useCallback(() => setFollowed(followedLeagues()), []));
  const leagues = useLoad(() => publicDirectory(search), search);
  const { session, account } = useSession();

  return (
    <Screen onRefresh={leagues.reload}>
      {session ? null : (
        <Button kind="secondary" label={t.view.staff} onPress={() => router.push('/sign-in')} />
      )}
      {session && account === 'pending' ? <Pending /> : null}
      <Field
        label={t.view.search}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={60}
      />
      {followed.length > 0 && !search ? (
        <Section title={t.view.followed}>
          {followed.map((league) => row(league.slug, league.name, league.slug))}
        </Section>
      ) : null}
      <Loaded {...leagues}>
        {(list) => (
          <Section title={followed.length > 0 && !search ? t.view.title : undefined}>
            {list.length === 0 ? (
              <Empty message={search ? t.view.noResults : t.view.noLeagues} />
            ) : null}
            {list.map((league) =>
              row(league.slug, league.name, t.view.divisions(Number(league.divisions))),
            )}
          </Section>
        )}
      </Loaded>
      <Button kind="secondary" label={t.privacy.title} onPress={() => router.push('/privacy')} />
    </Screen>
  );
}

/** A new account until the administrator approves it. */
function Pending() {
  const { checkAccount } = useSession();
  const { run, busy, error } = useAction();
  const toast = useToast();
  return (
    <Card padded>
      <AppText variant="heading">{t.view.pendingTitle}</AppText>
      <AppText muted>{t.view.pendingHelp}</AppText>
      <Notice kind="error" message={error} />
      <Button
        label={t.view.checkAgain}
        busy={busy}
        onPress={() =>
          void run(async () => {
            if ((await checkAccount()) === 'pending') toast(t.view.stillPending);
          })
        }
      />
      <Button
        kind="secondary"
        label={t.account.signOut}
        onPress={() => void supabase.auth.signOut()}
      />
      {/* The stores require deleting the account from the app. */}
      <ConfirmButton
        label={t.account.delete}
        warning={t.account.deleteWarning}
        busy={busy}
        onConfirm={() => void run(() => deleteAccount([]))}
      />
    </Card>
  );
}
