import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { BracketView } from '@/components/BracketView';
import { LeaderList } from '@/components/LeaderList';
import { byRound, byStage, MatchCard, matchWhen, stageTitle } from '@/components/matches';
import { StandingsTable } from '@/components/StandingsTable';
import {
  AppText,
  Badge,
  Chips,
  Empty,
  ListRow,
  Loaded,
  Screen,
  Section,
} from '@/components/ui';
import { publicDivision } from '@/features/api';
import { publicBracket, type PublicMatch } from '@/features/publicView';
import type { LeaderCategory } from '@/features/types';
import { t } from '@/i18n/es';
import { useLoad } from '@/lib/hooks';

type Data = Awaited<ReturnType<typeof publicDivision>>;
type View = keyof typeof t.view.sections;

export default function PublicDivisionScreen() {
  const { slug, division } = useLocalSearchParams<{ slug: string; division: string }>();
  const query = useLoad(() => publicDivision(slug, division), `${slug}/${division}`);

  const found = query.data?.division;

  return (
    <Screen
      title={found ? `${found.category} · ${t.competition.branches[found.branch]}` : undefined}
      subtitle={found?.competition}
      onRefresh={query.reload}
    >
      <Loaded {...query}>{(data) => <Content data={data} slug={slug} />}</Loaded>
    </Screen>
  );
}

function Content({ data, slug }: { data: Data; slug: string }) {
  const { division } = data;
  const [view, setView] = useState<View>('calendar');
  const names = new Map(data.teams.map((team) => [team.team_id, team.name]));
  const bracket = publicBracket(data.series, data.matches, names);
  const open = (match: string) => router.push(`/view/${slug}/match/${match}`);
  const sections: View[] = [
    'calendar',
    ...(division.format === 'single_elimination' ? [] : (['standings'] as const)),
    ...(bracket ? (['bracket'] as const) : []),
    'leaders',
    'teams',
  ];

  return (
    <>
      <Chips
        label={t.view.section}
        value={view}
        onChange={setView}
        options={sections.map((value) => ({ value, label: t.view.sections[value] }))}
      />
      {view === 'calendar' ? (
        <Calendar matches={data.matches} names={names} open={open} />
      ) : null}
      {view === 'standings' ? <Tables data={data} names={names} /> : null}
      {view === 'bracket' && bracket ? <BracketView bracket={bracket} onMatch={open} /> : null}
      {view === 'leaders' ? <Leaders data={data} names={names} /> : null}
      {view === 'teams' ? (
        <Section>
          {data.teams.length === 0 ? <Empty message={t.teams.empty} /> : null}
          {[...data.teams]
            .sort((a, b) => a.name.localeCompare(b.name, 'es'))
            .map((team) => (
              <ListRow
                key={team.team_id}
                leading={<Badge text={team.name.trim().charAt(0).toUpperCase()} />}
                title={team.name}
                onPress={() => router.push(`/view/${slug}/team/${team.team_id}`)}
              />
            ))}
        </Section>
      ) : null}
    </>
  );
}

function Calendar({
  matches,
  names,
  open,
}: {
  matches: PublicMatch[];
  names: Map<string, string>;
  open: (match: string) => void;
}) {
  const row = (match: PublicMatch) => (
    <MatchCard
      key={match.match_id}
      onPress={() => open(match.match_id)}
      match={{
        ...match,
        home_name: names.get(match.home_team_id) ?? '',
        away_name: names.get(match.away_team_id) ?? '',
      }}
      details={[
        match.group_name ? `${t.matches.group} ${match.group_name}` : null,
        match.series_game && match.series_game > 1 ? t.playoffs.game(match.series_game) : null,
        matchWhen({ ...match, venue_name: match.venue }),
        match.status === 'scheduled' ? null : t.matches.status[match.status],
      ]}
    />
  );

  if (matches.length === 0) return <Empty message={t.view.noMatches} />;
  return (
    <>
      {byRound(matches).map(([round, items]) => (
        <Section
          key={round ?? 'none'}
          title={round ? `${t.matches.round} ${round}` : t.matches.noRound}
        >
          {items.map(row)}
        </Section>
      ))}
      {byStage(matches).map((items) => (
        <Section key={items[0]!.match_id} title={stageTitle(items[0]!)}>
          {items.map(row)}
        </Section>
      ))}
    </>
  );
}

function Tables({ data, names }: { data: Data; names: Map<string, string> }) {
  const rows = data.standings.map((row) => ({ ...row, name: names.get(row.team_id) ?? '' }));
  if (rows.length === 0) return <Empty message={t.view.noStandings} />;
  return (
    <>
      {[...new Set(rows.map((row) => row.group_name))].map((group) => (
        <Section key={group ?? ''} title={group ? t.standings.group(group) : undefined}>
          <StandingsTable
            rows={rows.filter((row) => row.group_name === group)}
            modality={data.division.modality}
          />
        </Section>
      ))}
    </>
  );
}

function Leaders({ data, names }: { data: Data; names: Map<string, string> }) {
  const [category, setCategory] = useState<LeaderCategory>('points_average');
  const categories: LeaderCategory[] =
    data.division.modality === '5x5'
      ? ['points_average', 'points', 'made_3', 'made_2', 'made_1']
      : ['points_average', 'points', 'made_2', 'made_1'];
  const rows = data.leaders
    .filter((leader) => leader.category === category)
    .sort((a, b) => a.position - b.position);

  return (
    <Section>
      <Chips
        label={t.stats.category}
        value={category}
        onChange={setCategory}
        options={categories.map((value) => ({ value, label: t.stats.categories[value] }))}
      />
      {category === 'points_average' ? (
        <AppText variant="caption" muted>
          {t.stats.averageRule}
        </AppText>
      ) : null}
      {rows.length === 0 ? <Empty message={t.stats.noLeaders} /> : null}
      <LeaderList
        rows={rows.map((leader, index) => ({
          key: `${category}-${index}`,
          position: leader.position,
          name: leader.player_name,
          team: names.get(leader.team_id) ?? '',
          value:
            category === 'points_average'
              ? Number(leader.value).toFixed(1)
              : String(leader.value),
          note: t.stats.games(leader.games),
        }))}
      />
    </Section>
  );
}
