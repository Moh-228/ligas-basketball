import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { DateField } from '@/components/DateField';
import {
  AppText,
  Button,
  Card,
  CheckGroup,
  ChoiceGroup,
  ConfirmButton,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import { useToast } from '@/components/Toast';
import {
  getDivision,
  getLeague,
  listGroupTeams,
  listMatches,
  listTeams,
  listVenues,
  saveSchedule,
} from '@/features/api';
import {
  assignSlots,
  groupedRounds,
  isTime,
  missingRounds,
  type PlannedMatch,
} from '@/features/schedule';
import type { Division, League, Match, Team, Venue } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { formatDay } from '@/lib/validation';

interface Data {
  division: Division;
  league: League;
  teams: Team[];
  groups: string[][];
  venues: Venue[];
  matches: Match[];
}

export default function Generate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad<Data>(async () => {
    const division = await getDivision(id);
    const org = division.organization_id;
    const [league, teams, groupTeams, venues, matches] = await Promise.all([
      getLeague(org),
      listTeams(id),
      listGroupTeams(id),
      listVenues(org),
      // The whole league, to leave alone the venues other divisions use.
      listMatches({ org }),
    ]);
    const groups = new Map<string, string[]>();
    for (const { team_id, groups: group } of groupTeams) {
      groups.set(group.name, [...(groups.get(group.name) ?? []), team_id]);
    }
    return {
      division,
      league,
      teams,
      groups: [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([, ids]) => ids),
      venues,
      matches,
    };
  }, id);

  return (
    <Screen>
      <Loaded {...query}>{(data) => <Form {...data} />}</Loaded>
    </Screen>
  );
}

function Form({ division, league, teams, groups, venues, matches }: Data) {
  // Playoff matches belong to the bracket, not to this schedule.
  const own = matches.filter((m) => m.division_id === division.id && !m.series_id);
  const canReplace = own.every((m) => m.status === 'scheduled');
  const [mode, setMode] = useState<'add' | 'replace'>('add');
  const replace = own.length > 0 && mode === 'replace';
  const [legs, setLegs] = useState<'1' | '2'>('1');
  const [startDate, setStartDate] = useState<string | null>(null);
  const [weekdays, setWeekdays] = useState<string[]>(['6']);
  const [times, setTimes] = useState<string[]>([]);
  const [time, setTime] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>(venues.map((v) => v.id));
  const [preview, setPreview] = useState<PlannedMatch[]>();
  const [problem, setProblem] = useState<string>();
  const { run, busy, error } = useAction();
  const toast = useToast();

  if (league.role !== 'organizer' || !league.writable) {
    return <Notice kind="warning" message={t.common.readOnly} />;
  }
  if (teams.length < 2) return <Notice kind="warning" message={t.schedule.needTeams} />;

  const grouped = division.format === 'groups_playoffs';
  const assigned = groups.flat().length;
  if (grouped && (assigned < teams.length || groups.some((g) => g.length < 2))) {
    return (
      <Section>
        <Notice kind="warning" message={t.schedule.needGroups} />
        <Button label={t.groups.title} onPress={() => router.push(`/groups/${division.id}`)} />
      </Section>
    );
  }

  // Any change makes the preview outdated.
  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPreview(undefined);
    setProblem(undefined);
  };

  const build = () => {
    setPreview(undefined);
    if (!startDate || weekdays.length === 0 || times.length === 0) {
      return setProblem(t.schedule.needDays);
    }
    const pools = grouped ? groups : [teams.map((team) => team.id)];
    const kept = replace ? [] : own;
    const legCount = legs === '1' ? 1 : 2;
    const rounds = replace
      ? groupedRounds(pools, legCount)
      : missingRounds(
          pools,
          legCount,
          kept.map((m) => ({ home: m.home_team_id, away: m.away_team_id })),
        );
    if (rounds.length === 0) return setProblem(t.schedule.nothingMissing);
    const busySlots = matches
      .filter((m) => !(replace && m.division_id === division.id && !m.series_id))
      .flatMap((m) =>
        m.venue_id && m.local_date && m.local_time
          ? [{ venue: m.venue_id, date: m.local_date, time: m.local_time }]
          : [],
      );
    try {
      setProblem(undefined);
      setPreview(
        assignSlots(
          rounds,
          {
            startDate,
            weekdays: weekdays.map(Number),
            times,
            venues: selected,
            busy: busySlots,
          },
          Math.max(0, ...kept.map((m) => m.round ?? 0)) + 1,
        ),
      );
    } catch {
      setProblem(t.schedule.noSlots);
    }
  };

  const teamName = new Map(teams.map((team) => [team.id, team.name]));
  const venueName = new Map(venues.map((venue) => [venue.id, venue.name]));
  const save = () =>
    void run(async () => {
      await saveSchedule(division.id, preview!, replace);
      toast(t.common.saved);
      router.back();
    });

  return (
    <>
      {grouped ? <AppText muted>{t.schedule.groupsOnly}</AppText> : null}
      <Card padded>
      <AppText variant="heading">{t.schedule.format}</AppText>
      {own.length > 0 && canReplace ? (
        <ChoiceGroup
          label={t.schedule.mode}
          value={mode}
          onChange={change(setMode)}
          options={[
            { value: 'add', label: t.schedule.modeAdd },
            { value: 'replace', label: t.schedule.modeReplace },
          ]}
        />
      ) : null}
      <ChoiceGroup
        label={t.schedule.legs}
        value={legs}
        onChange={change(setLegs)}
        options={[
          { value: '1', label: t.schedule.oneLeg },
          { value: '2', label: t.schedule.twoLegs },
        ]}
      />
      </Card>
      <Card padded>
      <AppText variant="heading">{t.schedule.when}</AppText>
      <DateField
        label={t.schedule.startDate}
        mode="date"
        value={startDate}
        onChange={change(setStartDate)}
      />
      <CheckGroup
        label={t.schedule.weekdays}
        values={weekdays}
        onChange={change(setWeekdays)}
        options={t.schedule.days.map((day, index) => ({ value: String(index), label: day }))}
      />
      <Section>
        <AppText variant="label">{t.schedule.times}</AppText>
        {times.map((item) => (
          <Button
            key={item}
            kind="secondary"
            label={t.schedule.removeTime(item)}
            onPress={() => change(setTimes)(times.filter((other) => other !== item))}
          />
        ))}
        <DateField label={t.schedule.newTime} mode="time" value={time} onChange={setTime} />
        <Button
          kind="secondary"
          label={t.schedule.addTime}
          onPress={() => {
            if (time && isTime(time) && !times.includes(time)) {
              change(setTimes)([...times, time].sort());
              setTime(null);
            }
          }}
        />
      </Section>
      </Card>
      <Card padded>
        {venues.length > 0 ? (
          <CheckGroup
            label={t.schedule.venues}
            values={selected}
            onChange={change(setSelected)}
            options={venues.map((venue) => ({ value: venue.id, label: venue.name }))}
          />
        ) : (
          <AppText muted>{t.schedule.noVenues}</AppText>
        )}
        <Button
          kind="secondary"
          label={t.schedule.manageVenues}
          onPress={() => router.push(`/league/${division.organization_id}/venues`)}
        />
      </Card>
      <Notice kind="warning" message={problem} />
      <Button kind={preview ? 'secondary' : 'primary'} label={t.schedule.preview} onPress={build} />
      {preview ? (
        <Section title={t.schedule.previewTitle(preview.length)}>
          <AppText muted>{t.schedule.previewNote}</AppText>
          {preview.map((match) => (
            <ListRow
              key={`${match.round} ${match.home} ${match.away}`}
              title={`${teamName.get(match.home)} vs ${teamName.get(match.away)}`}
              subtitle={[
                `${t.matches.round} ${match.round}`,
                formatDay(match.date),
                match.time,
                match.venue ? venueName.get(match.venue) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          ))}
          <Notice kind="error" message={error} />
          {replace ? (
            <ConfirmButton
              label={t.schedule.save}
              warning={t.schedule.replaceWarning}
              busy={busy}
              onConfirm={save}
            />
          ) : (
            <Button label={t.schedule.save} busy={busy} onPress={save} />
          )}
        </Section>
      ) : null}
    </>
  );
}
