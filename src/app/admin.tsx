// The platform administrator's screen. The database refuses every call here to
// anyone else; the screen only hides what would be refused.
import { router } from 'expo-router';
import { useState } from 'react';
import { Panel } from '@/components/Panel';
import { useToast } from '@/components/Toast';
import {
  AppText,
  Button,
  Chips,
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
  adminDeleteLeague,
  adminDeleteUser,
  adminLeagues,
  adminUsers,
  approveUser,
  setSubscription,
  setUserDisabled,
} from '@/features/api';
import type { AdminLeague, AdminUser } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { formatDate } from '@/lib/validation';

type Tab = 'users' | 'leagues';

const userName = (user: AdminUser) => user.email ?? (user.display_name || t.scorers.noName);
const leagueNames = (user: AdminUser) => user.leagues.map((league) => league.name).join(', ');

function subscription({ status, ends_at }: AdminLeague) {
  const label = t.league.status[status ?? 'expired'];
  return ends_at ? `${label} · ${t.league.until} ${formatDate(ends_at)}` : label;
}

export default function Admin() {
  const [tab, setTab] = useState<Tab>('users');
  const [search, setSearch] = useState('');
  const [userId, setUserId] = useState<string>();
  const [leagueId, setLeagueId] = useState<string>();
  const users = useLoad(() => adminUsers(search), `users ${search}`);
  const leagues = useLoad(() => adminLeagues(search), `leagues ${search}`);
  const { run, busy, error } = useAction();
  const toast = useToast();

  // Read from the list, so the panel shows what changed after each action.
  const user = users.data?.find((item) => item.user_id === userId);
  const league = leagues.data?.find((item) => item.organization_id === leagueId);

  const change = (action: () => Promise<void>, done: string) =>
    void run(async () => {
      await action();
      await Promise.all([users.reload(), leagues.reload()]);
      toast(done);
    });

  return (
    <Screen onRefresh={tab === 'users' ? users.reload : leagues.reload}>
      <Chips<Tab>
        label={t.admin.section}
        options={[
          { value: 'users', label: t.admin.users },
          { value: 'leagues', label: t.admin.leagues },
        ]}
        value={tab}
        onChange={(value) => {
          setTab(value);
          setSearch('');
        }}
      />
      <Field
        label={t.admin.search}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
        help={tab === 'users' ? t.admin.userHelp : t.admin.leagueHelp}
      />
      {tab === 'users' ? (
        <Loaded {...users}>
          {(list) => (
            <Section>
              {list.length === 0 ? <Empty message={t.admin.noResults} /> : null}
              {list.map((item) => (
                <ListRow
                  key={item.user_id}
                  title={userName(item)}
                  subtitle={[
                    item.pending ? (item.verified ? t.admin.pendingTag : t.admin.unverifiedTag) : '',
                    item.display_name,
                    item.admin ? t.admin.adminTag : '',
                    item.disabled ? t.admin.disabledTag : '',
                    leagueNames(item) ? t.admin.organizes(leagueNames(item)) : '',
                    item.scoring > 0 ? t.admin.scoring(item.scoring) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  onPress={() => setUserId(item.user_id)}
                />
              ))}
            </Section>
          )}
        </Loaded>
      ) : (
        <Loaded {...leagues}>
          {(list) => (
            <Section>
              {list.length === 0 ? <Empty message={t.admin.noResults} /> : null}
              {list.map((item) => (
                <ListRow
                  key={item.organization_id}
                  title={item.name}
                  subtitle={`${item.slug} · ${subscription(item)}`}
                  onPress={() => setLeagueId(item.organization_id)}
                />
              ))}
            </Section>
          )}
        </Loaded>
      )}

      <Panel
        visible={Boolean(user)}
        title={user ? userName(user) : ''}
        onClose={() => setUserId(undefined)}
      >
        {user ? (
          // Keyed, so a half-confirmed action does not carry over to another account.
          <Section key={user.user_id}>
            <Notice kind="error" message={error} />
            {user.admin ? (
              <AppText>{t.admin.protected}</AppText>
            ) : (
              <>
                {user.pending && user.verified ? (
                  <Button
                    label={t.admin.approve}
                    busy={busy}
                    onPress={() => change(() => approveUser(user.user_id), t.admin.approved)}
                  />
                ) : null}
                {user.pending && !user.verified ? (
                  <AppText muted>{t.admin.unverifiedHelp}</AppText>
                ) : null}
                {user.disabled ? (
                  <Button
                    label={t.admin.enable}
                    busy={busy}
                    onPress={() =>
                      change(() => setUserDisabled(user.user_id, false), t.common.saved)
                    }
                  />
                ) : (
                  <ConfirmButton
                    label={t.admin.disable}
                    warning={t.admin.disableWarning}
                    busy={busy}
                    onConfirm={() =>
                      change(() => setUserDisabled(user.user_id, true), t.common.saved)
                    }
                  />
                )}
                <ConfirmButton
                  label={t.admin.deleteUser}
                  warning={t.admin.deleteUserWarning(leagueNames(user))}
                  busy={busy}
                  onConfirm={() =>
                    change(
                      () =>
                        adminDeleteUser(
                          user.user_id,
                          user.leagues.map((item) => item.id),
                        ),
                      t.common.deleted,
                    )
                  }
                />
              </>
            )}
          </Section>
        ) : null}
      </Panel>

      <Panel
        visible={Boolean(league)}
        title={league?.name ?? ''}
        onClose={() => setLeagueId(undefined)}
      >
        {league ? (
          <Section key={league.organization_id}>
            <AppText>{t.admin.organizer(league.organizer_email ?? '—')}</AppText>
            <AppText>{subscription(league)}</AppText>
            <AppText muted>
              {t.admin.counts(league.competitions, league.teams, league.matches)}
            </AppText>
            <Notice kind="error" message={error} />
            <Button
              label={t.admin.open}
              onPress={() => {
                setLeagueId(undefined);
                router.push(`/league/${league.organization_id}`);
              }}
            />
            <AppText variant="caption" muted>
              {t.admin.openHelp}
            </AppText>
            <Button
              kind="secondary"
              label={t.admin.addMonth}
              busy={busy}
              onPress={() =>
                change(() => setSubscription(league.organization_id, 1), t.common.saved)
              }
            />
            <Button
              kind="secondary"
              label={t.admin.addYear}
              busy={busy}
              onPress={() =>
                change(() => setSubscription(league.organization_id, 12), t.common.saved)
              }
            />
            <ConfirmButton
              label={t.admin.expire}
              warning={t.admin.expireWarning}
              busy={busy}
              onConfirm={() =>
                change(() => setSubscription(league.organization_id, 0), t.common.saved)
              }
            />
            <ConfirmButton
              label={t.admin.deleteLeague}
              warning={t.admin.deleteLeagueWarning}
              busy={busy}
              onConfirm={() =>
                change(() => adminDeleteLeague(league.organization_id), t.common.deleted)
              }
            />
          </Section>
        ) : null}
      </Panel>
    </Screen>
  );
}
