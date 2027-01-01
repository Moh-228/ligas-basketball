import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Panel } from '@/components/Panel';
import { useConfirmable } from '@/components/Confirmable';
import { DateField } from '@/components/DateField';
import { HeldReview } from '@/components/HeldReview';
import { divisionName, matchWhen, playoffStage, Sides } from '@/components/matches';
import {
  AppText,
  Button,
  Card,
  ChoiceGroup,
  ConfirmButton,
  Disclosure,
  Field,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import { useToast } from '@/components/Toast';
import {
  cancelForfeit,
  deleteMatch,
  forfeitMatch,
  getDivision,
  getHeld,
  getSheet,
  getLeague,
  listMatches,
  listMembers,
  listTeams,
  listVenues,
  saveMatch,
} from '@/features/api';
import { conflicts, isTime } from '@/features/schedule';
import type { HeldVersion, League, Match, Member, Team, Venue } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { shareScoresheet } from '@/lib/shareScoresheet';
import { isPositiveInteger } from '@/lib/validation';

interface Data {
  division: string;
  league: League;
  match: Match | null;
  held: HeldVersion[];
  /** Only loaded for whoever can edit. */
  form: { teams: Team[]; venues: Venue[]; members: Member[]; others: Match[] } | null;
}

export default function MatchScreen() {
  const { id, division: newIn } = useLocalSearchParams<{ id: string; division?: string }>();
  const query = useLoad<Data>(async () => {
    const match = id === 'new' ? null : ((await listMatches({ match: id }))[0] ?? null);
    if (id !== 'new' && !match) throw new Error('not allowed');
    const division = match?.division_id ?? newIn!;
    const org = match?.organization_id ?? (await getDivision(division)).organization_id;
    const league = await getLeague(org);
    const held = match && league.role === 'organizer' ? await getHeld(match.match_id) : [];
    if (league.role !== 'organizer' || !league.writable) {
      return { division, league, match, held, form: null };
    }
    const [teams, venues, members, others] = await Promise.all([
      listTeams(division),
      listVenues(org),
      listMembers(org),
      listMatches({ org }),
    ]);
    return { division, league, match, held, form: { teams, venues, members, others } };
  }, id);

  return (
    <Screen>
      <Loaded {...query}>{(data) => <Detail {...data} reload={query.reload} />}</Loaded>
    </Screen>
  );
}

function Detail({ division, league, match, held, form, reload }: Data & { reload: () => Promise<void> }) {
  const userId = useSession().session?.user.id;
  const open = !match || match.status === 'scheduled' || match.status === 'in_progress';
  const mayScore =
    match !== null && (league.role === 'organizer' || match.scorer_user_id === userId);
  const sheetLabel =
    match?.status === 'finished'
      ? league.role === 'organizer' && league.writable
        ? t.sheet.correct
        : t.sheet.view
      : match && match.status !== 'forfeit' && league.writable
        ? t.sheet.open
        : null;
  const canForfeit =
    match?.status === 'scheduled' &&
    league.writable &&
    (league.role === 'organizer' || match.scorer_user_id === userId);

  return (
    <>
      {match ? (
        <Card padded>
          <Sides match={match} />
          <AppText variant="label">{t.matches.status[match.status]}</AppText>
          <AppText muted>{divisionName(match)}</AppText>
          <AppText muted>
            {[
              playoffStage(match),
              match.round ? `${t.matches.round} ${match.round}` : null,
              match.group_name ? `${t.matches.group} ${match.group_name}` : null,
              matchWhen(match),
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          {match.scorer_name ? (
            <AppText muted>{`${t.matches.scorer}: ${match.scorer_name}`}</AppText>
          ) : null}
        </Card>
      ) : null}
      {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
      {match && mayScore && sheetLabel ? (
        <Button label={sheetLabel} onPress={() => router.push(`/sheet/${match.match_id}`)} />
      ) : null}
      {match && mayScore ? <Download match={match} /> : null}
      {match?.status === 'finished' ? (
        <Button
          kind="secondary"
          label={t.view.matchStats}
          onPress={() => router.push(`/view/${league.slug}/match/${match.match_id}`)}
        />
      ) : null}
      {match && held.length > 0 ? (
        <HeldReview match={match} held={held} writable={league.writable} reload={reload} />
      ) : null}
      {form && open ? (
        match ? (
          <Disclosure title={t.matches.edit}>
            <EditForm division={division} match={match} {...form} />
          </Disclosure>
        ) : (
          <EditForm division={division} match={match} {...form} />
        )
      ) : null}
      {match && canForfeit ? <NoShow match={match} reload={reload} /> : null}
      {match && form && match.status === 'forfeit' ? (
        <CancelNoShow match={match} reload={reload} />
      ) : null}
      {match && form && match.status === 'scheduled' && !match.series_id ? (
        <Delete match={match} />
      ) : null}
    </>
  );
}

/** The sheet as the server has it, as a PDF to save or send. */
function Download({ match }: { match: Match }) {
  const { run, busy, error } = useAction();
  return (
    <Section>
      <Button
        kind="secondary"
        label={t.pdf.download}
        busy={busy}
        onPress={() =>
          void run(async () => shareScoresheet(match, await getSheet(match.match_id)))
        }
      />
      <AppText variant="caption" muted>
        {t.pdf.help}
      </AppText>
      <Notice kind="error" message={error} />
    </Section>
  );
}

const none = 'none';

function EditForm({
  division,
  match,
  teams,
  venues,
  members,
  others,
}: NonNullable<Data['form']> & { division: string; match: Match | null }) {
  const [home, setHome] = useState(match?.home_team_id);
  const [away, setAway] = useState(match?.away_team_id);
  const [round, setRound] = useState(match?.round ? String(match.round) : '');
  const [date, setDate] = useState(match?.local_date ?? null);
  const [time, setTime] = useState(match?.local_time ?? null);
  const [venue, setVenue] = useState(match?.venue_id ?? none);
  const [scorer, setScorer] = useState(match?.scorer_user_id ?? none);
  const [problem, setProblem] = useState<string>();
  const toast = useToast();
  const { run, busy, error } = useAction();

  const teamOptions = teams.map((team) => ({ value: team.id, label: team.name }));
  const warnings =
    home && away
      ? conflicts(
          {
            match_id: match?.match_id ?? 'new',
            home_team_id: home,
            away_team_id: away,
            venue_id: venue === none ? null : venue,
            local_date: date,
            local_time: time,
            scorer_user_id: scorer === none ? null : scorer,
          },
          others,
        )
      : [];

  const edit = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
  };

  const save = () => {
    if (!home || !away || home === away) return setProblem(t.matches.chooseTeams);
    if (round && !isPositiveInteger(round)) return setProblem(t.matches.invalidRound);
    if ((time && !date) || (time && !isTime(time))) return setProblem(t.matches.timeNeedsDate);
    setProblem(undefined);
    void run(async () => {
      await saveMatch({
        id: match?.match_id ?? null,
        division,
        round: round ? Number(round) : null,
        home,
        away,
        venue: venue === none ? null : venue,
        date,
        time,
        scorer: scorer === none ? null : scorer,
      });
      toast(t.common.saved);
      if (!match) router.back();
    });
  };

  return (
    <Section>
      {match?.series_id ? (
        <AppText muted>{t.playoffs.fixedTeams}</AppText>
      ) : (
        <>
          <ChoiceGroup
            label={t.matches.home}
            value={home}
            onChange={edit(setHome)}
            options={teamOptions}
          />
          <ChoiceGroup
            label={t.matches.away}
            value={away}
            onChange={edit(setAway)}
            options={teamOptions}
          />
          <Field
            label={t.matches.round}
            value={round}
            onChangeText={edit(setRound)}
            keyboardType="number-pad"
            maxLength={3}
          />
        </>
      )}
      <DateField
        label={t.matches.date}
        mode="date"
        value={date}
        onChange={(value) => {
          edit(setDate)(value);
          if (!value) setTime(null);
        }}
        clearLabel={t.matches.noDate}
      />
      <DateField
        label={t.matches.time}
        mode="time"
        value={time}
        onChange={edit(setTime)}
        clearLabel={t.matches.noTime}
      />
      <ChoiceGroup
        label={t.matches.venue}
        value={venue}
        onChange={edit(setVenue)}
        options={[
          { value: none, label: t.matches.noVenue },
          ...venues.map((item) => ({ value: item.id, label: item.name })),
        ]}
      />
      <ChoiceGroup
        label={t.matches.scorer}
        value={scorer}
        onChange={edit(setScorer)}
        options={[
          { value: none, label: t.matches.noScorer },
          ...members
            .filter((member) => member.status === 'active')
            .map((member) => ({
              value: member.user_id,
              label: member.profiles?.display_name || t.scorers.noName,
            })),
        ]}
      />
      {warnings.map((warning) => (
        <Notice key={warning} kind="warning" message={t.matches.conflicts[warning]} />
      ))}
      <Notice kind="warning" message={problem} />
      <Notice kind="error" message={error} />
      <Button
        kind={match ? 'secondary' : 'primary'}
        label={t.common.save}
        busy={busy}
        onPress={save}
      />
    </Section>
  );
}

function NoShow({ match, reload }: { match: Match; reload: () => Promise<void> }) {
  const { run, busy, error } = useAction();
  const [asking, setAsking] = useState(false);
  const mark = (home: boolean, away: boolean) => () =>
    void run(async () => {
      await forfeitMatch(match.match_id, home, away);
      await reload();
    });

  return (
    <>
      <Button kind="secondary" label={t.matches.noShow} onPress={() => setAsking(true)} />
      <Panel visible={asking} title={t.matches.noShow} onClose={() => setAsking(false)}>
      <AppText muted>{t.matches.noShowHelp}</AppText>
      {(
        [
          [t.matches.absent(match.home_name), true, false],
          [t.matches.absent(match.away_name), false, true],
          [t.matches.bothAbsent, true, true],
        ] as const
      ).map(([label, home, away]) => (
        <ConfirmButton
          key={label}
          label={label}
          warning={t.matches.noShowWarning}
          busy={busy}
          onConfirm={mark(home, away)}
        />
      ))}
      <Notice kind="error" message={error} />
      </Panel>
    </>
  );
}

function CancelNoShow({ match, reload }: { match: Match; reload: () => Promise<void> }) {
  const { attempt, busy, error, warning } = useConfirmable();
  return (
    <Section>
      <ConfirmButton
        label={t.matches.cancelNoShow}
        warning={t.matches.cancelNoShowWarning}
        busy={busy}
        onConfirm={() =>
          void attempt(async (confirmed) => {
            await cancelForfeit(match.match_id, confirmed);
            await reload();
          })
        }
      />
      {warning}
      <Notice kind="error" message={error} />
    </Section>
  );
}

function Delete({ match }: { match: Match }) {
  const { run, busy, error } = useAction();
  return (
    <Section>
      <ConfirmButton
        label={t.matches.delete}
        warning={t.matches.deleteWarning}
        busy={busy}
        onConfirm={() =>
          void run(async () => {
            await deleteMatch(match.match_id);
            router.back();
          })
        }
      />
      <Notice kind="error" message={error} />
    </Section>
  );
}
