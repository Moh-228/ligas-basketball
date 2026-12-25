import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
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
  createTeam,
  getDivision,
  getLeague,
  listTeams,
  setAbbreviateNames,
} from '@/features/api';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { colors, size, space } from '@/theme';

export default function DivisionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const division = await getDivision(id);
    const [league, teams] = await Promise.all([
      getLeague(division.organization_id),
      listTeams(id),
    ]);
    return { division, league, teams };
  }, id);
  const [name, setName] = useState('');
  const [invalid, setInvalid] = useState<string>();
  const { run, busy, error } = useAction();

  return (
    <Screen>
      <Loaded {...query}>
        {({ division, league, teams }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          const submit = () => {
            if (!name.trim()) return setInvalid(t.teams.invalidName);
            setInvalid(undefined);
            void run(async () => {
              await createTeam(division, name.trim());
              setName('');
              await query.reload();
            });
          };
          return (
            <>
              <AppText variant="title">
                {`${division.categories.name} · ${t.competition.branches[division.branch]}`}
              </AppText>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              <Section>
                <ListRow title={t.schedule.title} onPress={() => router.push(`/schedule/${id}`)} />
                {division.format !== 'single_elimination' ? (
                  <ListRow
                    title={t.standings.title}
                    onPress={() => router.push(`/standings/${id}`)}
                  />
                ) : null}
                <ListRow title={t.playoffs.title} onPress={() => router.push(`/playoffs/${id}`)} />
                <ListRow title={t.stats.leaders} onPress={() => router.push(`/leaders/${id}`)} />
                {canEdit && division.format === 'groups_playoffs' ? (
                  <ListRow title={t.groups.title} onPress={() => router.push(`/groups/${id}`)} />
                ) : null}
              </Section>
              <Section title={t.teams.title}>
                {teams.length === 0 ? <Empty message={t.teams.empty} /> : null}
                {teams.map((team) => (
                  <ListRow
                    key={team.id}
                    title={team.name}
                    onPress={() => router.push(`/team/${team.id}`)}
                  />
                ))}
              </Section>
              <Notice kind="error" message={error} />
              {canEdit ? (
                <>
                  <Section>
                    <Field
                      label={t.teams.name}
                      value={name}
                      onChangeText={setName}
                      maxLength={80}
                      error={invalid}
                      onSubmitEditing={submit}
                    />
                    <Button label={t.common.add} busy={busy} onPress={submit} />
                  </Section>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.md,
                      minHeight: size.touch,
                    }}
                  >
                    <AppText style={{ flex: 1 }}>{t.competition.abbreviate}</AppText>
                    <Switch
                      accessibilityLabel={t.competition.abbreviate}
                      value={division.abbreviate_player_names}
                      trackColor={{ true: colors.primary, false: colors.border }}
                      onValueChange={(value) =>
                        void run(async () => {
                          await setAbbreviateNames(division.id, value);
                          await query.reload();
                        })
                      }
                    />
                  </View>
                </>
              ) : null}
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}
