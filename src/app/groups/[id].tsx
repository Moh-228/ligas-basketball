import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Card, ChoiceGroup, Loaded, Notice, Screen, Section } from '@/components/ui';
import { useToast } from '@/components/Toast';
import {
  getDivision,
  getLeague,
  listGroupTeams,
  listMatches,
  listTeams,
  saveGroups,
} from '@/features/api';
import type { GroupTeam, League, Match, Team } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';

interface Data {
  league: League;
  teams: Team[];
  groupTeams: GroupTeam[];
  matches: Match[];
}

export default function Groups() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad<Data>(async () => {
    const division = await getDivision(id);
    const [league, teams, groupTeams, matches] = await Promise.all([
      getLeague(division.organization_id),
      listTeams(id),
      listGroupTeams(id),
      listMatches({ division: id }),
    ]);
    return { league, teams, groupTeams, matches };
  }, id);

  return (
    <Screen>
      <Loaded {...query}>{(data) => <Form division={id} {...data} />}</Loaded>
    </Screen>
  );
}

const letters = 'ABCDEFGH';

function Form({ division, league, teams, groupTeams, matches }: Data & { division: string }) {
  const [assignment, setAssignment] = useState<Record<string, string>>(() =>
    Object.fromEntries(groupTeams.map((item) => [item.team_id, item.groups.name])),
  );
  const [count, setCount] = useState(() =>
    String(Math.max(2, new Set(groupTeams.map((item) => item.groups.name)).size)),
  );
  const [problem, setProblem] = useState<string>();
  const { run, busy, error } = useAction();
  const toast = useToast();

  if (league.role !== 'organizer' || !league.writable) {
    return <Notice kind="warning" message={t.common.readOnly} />;
  }
  if (matches.length > 0) return <Notice kind="warning" message={t.groups.locked} />;
  if (teams.length < 4) return <Notice kind="warning" message={t.groups.tooSmall} />;

  const names = [...letters.slice(0, Number(count))];
  // Each group needs two teams.
  const options = [2, 3, 4, 5, 6, 7, 8].filter((n) => n * 2 <= teams.length);

  const draw = () => {
    const shuffled = [...teams];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }
    setAssignment(Object.fromEntries(shuffled.map((team, i) => [team.id, names[i % names.length]!])));
    setProblem(undefined);
  };

  const save = () => {
    const groups = names.map((name) =>
      teams.filter((team) => assignment[team.id] === name).map((team) => team.id),
    );
    if (groups.flat().length < teams.length || groups.some((group) => group.length < 2)) {
      return setProblem(t.groups.tooSmall);
    }
    setProblem(undefined);
    void run(async () => {
      await saveGroups(division, groups);
      toast(t.common.saved);
      router.back();
    });
  };

  return (
    <>
      <Section>
        <ChoiceGroup
          label={t.groups.count}
          value={count}
          onChange={(value) => {
            setCount(value);
            setAssignment({});
          }}
          options={options.map((n) => ({ value: String(n), label: String(n) }))}
        />
        <Button kind="secondary" label={t.groups.draw} onPress={draw} />
      </Section>
      <Section>
        {teams.map((team) => (
          <Card padded key={team.id}>
            <ChoiceGroup
              label={t.groups.team(team.name)}
              value={assignment[team.id]}
              onChange={(name) => setAssignment({ ...assignment, [team.id]: name })}
              options={names.map((name) => ({ value: name, label: t.groups.name(name) }))}
            />
          </Card>
        ))}
      </Section>
      <Notice kind="warning" message={problem} />
      <Notice kind="error" message={error} />
      <Button label={t.groups.save} busy={busy} onPress={save} />
    </>
  );
}
