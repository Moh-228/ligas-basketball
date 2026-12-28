import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { BracketView, seeded } from '@/components/BracketView';
import { Reorder } from '@/components/Reorder';
import {
  AppText,
  Button,
  Card,
  ChoiceGroup,
  ConfirmButton,
  Empty,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import {
  deletePlayoffs,
  generatePlayoffs,
  getDivision,
  getLeague,
  getPlayoffs,
  previewPlayoffs,
  regeneratePlayoffs,
} from '@/features/api';
import { fullSizes } from '@/features/playoffs';
import type { PlayoffOptions, PlayoffPlan, Playoffs } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';

const p = t.playoffs;

export default function PlayoffsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const [division, playoffs] = await Promise.all([getDivision(id), getPlayoffs(id)]);
    const league = await getLeague(division.organization_id);
    return { division, league, playoffs };
  }, id);
  const data = query.data;

  return (
    <Screen
      title={
        data
          ? `${data.division.categories.name} · ${t.competition.branches[data.division.branch]}`
          : undefined
      }
      barTitle={p.title}
      onRefresh={query.reload}
    >
      <Loaded {...query}>
        {({ league, playoffs }) => (
          <>
            {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
            {playoffs.loose_matches > 0 ? (
              <Notice kind="warning" message={p.loose(playoffs.loose_matches)} />
            ) : null}
            {playoffs.bracket ? (
              <Existing division={id} playoffs={playoffs} reload={query.reload} />
            ) : playoffs.can_edit ? (
              <Setup division={id} playoffs={playoffs} reload={query.reload} />
            ) : (
              <Empty message={p.empty} />
            )}
          </>
        )}
      </Loaded>
    </Screen>
  );
}

function Existing({
  division,
  playoffs,
  reload,
}: {
  division: string;
  playoffs: Playoffs;
  reload: () => Promise<void>;
}) {
  const bracket = playoffs.bracket!;
  const { run, busy, error } = useAction();
  return (
    <>
      {bracket.stale ? (
        <Section>
          <Notice kind="warning" message={p.stale} />
          {bracket.started ? (
            <AppText muted>{p.staleStarted}</AppText>
          ) : playoffs.can_edit ? (
            <ConfirmButton
              label={p.regenerate}
              warning={p.regenerateWarning}
              busy={busy}
              onConfirm={() =>
                void run(async () => {
                  await regeneratePlayoffs(division);
                  await reload();
                })
              }
            />
          ) : null}
        </Section>
      ) : null}
      <BracketView bracket={bracket} reload={reload} />
      {playoffs.can_edit ? (
        <Section>
          {bracket.started ? (
            <AppText muted>{p.locked}</AppText>
          ) : (
            <ConfirmButton
              label={p.delete}
              warning={p.deleteWarning}
              busy={busy}
              onConfirm={() =>
                void run(async () => {
                  await deletePlayoffs(division);
                  await reload();
                })
              }
            />
          )}
          <Notice kind="error" message={error} />
        </Section>
      ) : null}
    </>
  );
}

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

function Setup({
  division,
  playoffs,
  reload,
}: {
  division: string;
  playoffs: Playoffs;
  reload: () => Promise<void>;
}) {
  const { format, teams, group_count: groupCount, min_group: minGroup } = playoffs;
  const elimination = format === 'single_elimination';
  const grouped = format === 'groups_playoffs';
  const [options, setOptions] = useState<PlayoffOptions>({
    series_length: 1,
    third_place: false,
    ...(elimination ? { method: 'draw' as const } : {}),
  });
  const [plan, setPlan] = useState<PlayoffPlan>();
  const [order, setOrder] = useState(() => teams.map((team) => team.id));
  const { run, busy, error } = useAction();

  if (teams.length < 2) return <Notice kind="warning" message={p.problems.few_teams} />;

  /** What is sent: the order by hand is kept apart while it is being edited. */
  const sent = (next: PlayoffOptions) => (next.method === 'manual' ? { ...next, order } : next);
  const preview = (next: PlayoffOptions) => {
    setOptions(next);
    setPlan(undefined);
    void run(async () => setPlan(await previewPlayoffs(division, sent(next))));
  };
  // Any change makes the preview outdated, and a new size needs a new authorization.
  const change = (part: PlayoffOptions, resize = false) => {
    setOptions({ ...options, ...part, ...(resize ? { allow_byes: false, order: undefined } : {}) });
    setPlan(undefined);
  };
  const generate = (confirmMissing: boolean) =>
    void run(async () => {
      try {
        await generatePlayoffs(division, sent(options), confirmMissing);
      } finally {
        await reload();
      }
    });

  const size = grouped ? options.per_group : options.qualifiers;
  const shown = size ?? (grouped ? plan?.per_group : plan?.qualifiers);

  return (
    <>
      <Card padded>
        {elimination ? (
          <>
            <ChoiceGroup
              label={p.method}
              value={options.method}
              onChange={(method) => change({ method }, true)}
              options={[
                { value: 'draw', label: p.draw },
                { value: 'manual', label: p.manual },
              ]}
            />
            {options.method === 'manual' ? (
              <>
                <AppText muted>{p.manualHelp}</AppText>
                <Reorder
                  busy={busy}
                  items={order.map((key) => ({
                    key,
                    label: teams.find((team) => team.id === key)?.name ?? '',
                  }))}
                  onChange={(keys) => {
                    setOrder(keys);
                    setPlan(undefined);
                  }}
                />
              </>
            ) : null}
          </>
        ) : (
          <>
            <ChoiceGroup
              label={grouped ? p.perGroup : p.qualifiers}
              value={shown ? String(shown) : undefined}
              onChange={(value) =>
                change(
                  grouped ? { per_group: Number(value) } : { qualifiers: Number(value) },
                  true,
                )
              }
              options={(grouped
                ? range(1, minGroup).filter((n) => n * groupCount >= 2 && n * groupCount <= 32)
                : range(2, Math.min(teams.length, 32))
              ).map((n) => ({ value: String(n), label: String(n) }))}
            />
            {grouped && shown ? <AppText muted>{p.total(shown * groupCount)}</AppText> : null}
          </>
        )}
        <ChoiceGroup
          label={p.series}
          value={String(options.series_length)}
          onChange={(value) => change({ series_length: value === '3' ? 3 : 1 })}
          options={[
            { value: '1', label: p.oneGame },
            { value: '3', label: p.bestOfThree },
          ]}
        />
        <ChoiceGroup
          label={p.third}
          value={options.third_place ? 'yes' : 'no'}
          onChange={(value) => change({ third_place: value === 'yes' })}
          options={[
            { value: 'no', label: t.common.no },
            { value: 'yes', label: t.common.yes },
          ]}
        />
      </Card>
      <Notice kind="error" message={error} />
      <Button
        kind={plan ? 'secondary' : 'primary'}
        label={p.preview}
        busy={busy}
        onPress={() => preview(options)}
      />
      {plan ? (
        <Preview
          division={division}
          plan={plan}
          options={options}
          teamCount={teams.length}
          grouped={grouped}
          busy={busy}
          onOptions={preview}
          onGenerate={generate}
        />
      ) : null}
    </>
  );
}

function Preview({
  division,
  plan,
  options,
  teamCount,
  grouped,
  busy,
  onOptions,
  onGenerate,
}: {
  division: string;
  plan: PlayoffPlan;
  options: PlayoffOptions;
  teamCount: number;
  grouped: boolean;
  busy: boolean;
  onOptions: (options: PlayoffOptions) => void;
  onGenerate: (confirmMissing: boolean) => void;
}) {
  const draw = options.method === 'draw';
  const missing = plan.warnings.find((warning) => warning.code === 'missing');
  const crossTies = plan.problems.filter((problem) => problem.code === 'cross_tie');
  const name = (seed: number) => plan.seeds.find((team) => team.seed === seed)?.name ?? null;

  return (
    <Section title={p.previewTitle}>
      {plan.problems.map((problem, index) => {
        const teams = problem.teams?.join(', ') ?? '';
        if (problem.code === 'needs_byes') {
          return (
            <Section key={index}>
              <Notice kind="warning" message={p.byesNotice(plan.qualifiers, plan.byes)} />
              <Button
                label={p.allowByes(plan.byes)}
                busy={busy}
                onPress={() => onOptions({ ...options, allow_byes: true })}
              />
              {/* With groups the total is changed above; in elimination everyone plays. */}
              {grouped || options.method
                ? null
                : fullSizes(plan.qualifiers, teamCount).map((size) => (
                    <Button
                      key={size}
                      kind="secondary"
                      label={p.use(size)}
                      busy={busy}
                      onPress={() => onOptions({ ...options, qualifiers: size, allow_byes: false })}
                    />
                  ))}
            </Section>
          );
        }
        if (problem.code === 'cross_tie') return null;
        const message =
          problem.code === 'tie'
            ? p.tie(teams)
            : problem.code === 'pending'
              ? p.pending(problem.count!)
              : p.problems[problem.code];
        return <Notice key={index} kind="warning" message={message} />;
      })}
      {plan.problems.some((problem) => problem.code === 'tie') ? (
        <Button
          kind="secondary"
          label={t.standings.title}
          onPress={() => router.push(`/standings/${division}`)}
        />
      ) : null}
      {crossTies.map((problem) => (
        <CrossTie
          key={problem.ids!.join()}
          ids={problem.ids!}
          names={problem.teams!}
          busy={busy}
          onSave={(ids) => onOptions({ ...options, order: [...(options.order ?? []), ...ids] })}
        />
      ))}
      {plan.warnings.map((warning) => (
        <Notice
          key={warning.code}
          kind="warning"
          message={
            warning.code === 'missing'
              ? p.missing(warning.count!)
              : warning.code === 'held'
                ? p.held(warning.count!)
                : p.sameGroup
          }
        />
      ))}
      {plan.byes > 0 && options.allow_byes ? (
        <Section>
          <AppText muted>{p.byesAllowed(plan.byes)}</AppText>
          <Button
            kind="secondary"
            label={p.removeByes}
            onPress={() => onOptions({ ...options, allow_byes: false })}
          />
        </Section>
      ) : null}
      {plan.problems.length === 0 ? (
        <>
          {plan.pairs.map((pair) => (
            <ListRow
              key={pair.position}
              title={
                pair.away_seed === null
                  ? seeded(pair.home_seed, name(pair.home_seed))
                  : `${seeded(pair.home_seed, name(pair.home_seed))} vs ${seeded(pair.away_seed, name(pair.away_seed))}`
              }
              subtitle={pair.away_seed === null ? p.bye : undefined}
            />
          ))}
          {draw ? <AppText muted>{p.drawWarning}</AppText> : null}
          <AppText muted>{p.generateWarning}</AppText>
          {missing ? (
            <ConfirmButton
              label={p.confirmMissing}
              warning={p.missing(missing.count!)}
              busy={busy}
              onConfirm={() => onGenerate(true)}
            />
          ) : (
            <Button
              label={draw ? p.drawAndGenerate : p.generate}
              busy={busy}
              onPress={() => onGenerate(false)}
            />
          )}
        </>
      ) : null}
    </Section>
  );
}

/** Teams level across groups: the organizer decides who is seeded higher. */
function CrossTie({
  ids,
  names,
  busy,
  onSave,
}: {
  ids: string[];
  names: string[];
  busy: boolean;
  onSave: (ids: string[]) => void;
}) {
  const [order, setOrder] = useState(ids);
  return (
    <Section>
      <Notice kind="warning" message={p.crossTie(names.join(', '))} />
      <Reorder
        busy={busy}
        items={order.map((key) => ({ key, label: names[ids.indexOf(key)]! }))}
        onChange={setOrder}
      />
      <Button label={t.standings.saveOrder} busy={busy} onPress={() => onSave(order)} />
    </Section>
  );
}
