import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, GitFork, ListOrdered, Medal, Users } from 'lucide-react-native';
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
import { useToast } from '@/components/Toast';
import { Panel } from '@/components/Panel';
import { Tile, Tiles } from '@/components/Tiles';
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
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  const data = query.data;

  return (
    <Screen
      title={
        data
          ? `${data.division.categories.name} · ${t.competition.branches[data.division.branch]}`
          : undefined
      }
      barTitle={t.teams.title}
      onRefresh={query.reload}
    >
      <Loaded {...query}>
        {({ division, league, teams }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          const submit = () => {
            if (!name.trim()) return setInvalid(t.teams.invalidName);
            setInvalid(undefined);
            void run(async () => {
              await createTeam(division, name.trim());
              setName('');
              setAdding(false);
              await query.reload();
              toast(t.common.added(name.trim()));
            });
          };
          return (
            <>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              <Tiles>
                <Tile
                  icon={CalendarDays}
                  wide
                  title={t.schedule.title}
                  onPress={() => router.push(`/schedule/${id}`)}
                />
                {division.format !== 'single_elimination' ? (
                  <Tile
                    icon={ListOrdered}
                    title={t.standings.title}
                    onPress={() => router.push(`/standings/${id}`)}
                  />
                ) : null}
                <Tile
                  icon={GitFork}
                  title={t.playoffs.title}
                  onPress={() => router.push(`/playoffs/${id}`)}
                />
                <Tile
                  icon={Medal}
                  title={t.stats.leaders}
                  onPress={() => router.push(`/leaders/${id}`)}
                />
                {canEdit && division.format === 'groups_playoffs' ? (
                  <Tile
                    icon={Users}
                    title={t.groups.title}
                    onPress={() => router.push(`/groups/${id}`)}
                  />
                ) : null}
              </Tiles>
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
                  <Button label={t.teams.add} onPress={() => setAdding(true)} />
                  <Panel visible={adding} title={t.teams.add} onClose={() => setAdding(false)}>
                    <Field
                      label={t.teams.name}
                      value={name}
                      onChangeText={setName}
                      maxLength={80}
                      error={invalid}
                      onSubmitEditing={submit}
                    />
                    <Notice kind="error" message={error} />
                    <Button label={t.common.add} busy={busy} onPress={submit} />
                  </Panel>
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
