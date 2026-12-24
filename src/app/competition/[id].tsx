import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  AppText,
  Button,
  ChoiceGroup,
  Empty,
  Field,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import {
  createDivision,
  getCompetition,
  getLeague,
  listCategories,
  listDivisions,
  updateRules,
} from '@/features/api';
import type { Branch, Category, Competition, DivisionFormat } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { isPositiveInteger } from '@/lib/validation';

const branches: Branch[] = ['men', 'women', 'mixed'];
const formats: DivisionFormat[] = ['round_robin', 'groups_playoffs', 'single_elimination'];

export default function CompetitionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const competition = await getCompetition(id);
    const [league, divisions, categories] = await Promise.all([
      getLeague(competition.organization_id),
      listDivisions(id),
      listCategories(competition.organization_id),
    ]);
    return { competition, league, divisions, categories };
  }, id);

  return (
    <Screen>
      <Loaded {...query}>
        {({ competition, league, divisions, categories }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          return (
            <>
              <Stack.Screen options={{ title: competition.name }} />
              <AppText variant="title">{competition.name}</AppText>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              <Section title={t.competition.divisions}>
                {divisions.length === 0 ? <Empty message={t.competition.noDivisions} /> : null}
                {divisions.map((division) => (
                  <ListRow
                    key={division.id}
                    title={`${division.categories.name} · ${t.competition.branches[division.branch]}`}
                    subtitle={t.competition.formats[division.format]}
                    onPress={() => router.push(`/division/${division.id}`)}
                  />
                ))}
              </Section>
              {canEdit ? (
                <>
                  <NewDivision
                    competition={competition}
                    categories={categories}
                    onCreated={query.reload}
                  />
                  <Rules competition={competition} />
                </>
              ) : null}
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}

function NewDivision({
  competition,
  categories,
  onCreated,
}: {
  competition: Competition;
  categories: Category[];
  onCreated: () => Promise<void>;
}) {
  const [category, setCategory] = useState<string>();
  const [branch, setBranch] = useState<Branch>('men');
  const [format, setFormat] = useState<DivisionFormat>('round_robin');
  const { run, busy, error } = useAction();
  const selected = category ?? categories[0]?.id;

  if (!selected) {
    return (
      <Section title={t.competition.addDivision}>
        <AppText>{t.competition.needCategory}</AppText>
        <Button
          label={t.league.categories}
          onPress={() => router.push(`/league/${competition.organization_id}/categories`)}
        />
      </Section>
    );
  }

  return (
    <Section title={t.competition.addDivision}>
      <ChoiceGroup
        label={t.competition.category}
        value={selected}
        onChange={setCategory}
        options={categories.map((item) => ({ value: item.id, label: item.name }))}
      />
      <ChoiceGroup
        label={t.competition.branch}
        value={branch}
        onChange={setBranch}
        options={branches.map((value) => ({ value, label: t.competition.branches[value] }))}
      />
      <ChoiceGroup
        label={t.competition.format}
        value={format}
        onChange={setFormat}
        options={formats.map((value) => ({ value, label: t.competition.formats[value] }))}
      />
      <Notice kind="error" message={error} />
      <Button
        label={t.common.add}
        busy={busy}
        onPress={() =>
          void run(async () => {
            await createDivision(competition, selected, branch, format);
            await onCreated();
          })
        }
      />
    </Section>
  );
}

function Rules({ competition }: { competition: Competition }) {
  const { rules, modality } = competition;
  const full = modality === '5x5';
  const [values, setValues] = useState({
    periods: String(rules.periods),
    period_minutes: String(rules.period_minutes),
    limit: String(full ? rules.personal_foul_limit : rules.target_score),
    forfeit: String(rules.forfeit_score[0]),
  });
  const [submitted, setSubmitted] = useState(false);
  const [saved, setSaved] = useState(false);
  const { run, busy, error } = useAction();

  const field = (key: keyof typeof values, label: string) => (
    <Field
      label={label}
      value={values[key]}
      keyboardType="number-pad"
      maxLength={3}
      onChangeText={(value) => {
        setValues({ ...values, [key]: value });
        setSaved(false);
      }}
      error={submitted && !isPositiveInteger(values[key]) ? t.competition.invalidNumber : undefined}
    />
  );

  const save = () => {
    setSubmitted(true);
    if (!Object.values(values).every(isPositiveInteger)) return;
    void run(async () => {
      await updateRules(competition.id, {
        ...rules,
        periods: Number(values.periods),
        period_minutes: Number(values.period_minutes),
        [full ? 'personal_foul_limit' : 'target_score']: Number(values.limit),
        forfeit_score: [Number(values.forfeit), 0],
      });
      setSaved(true);
    });
  };

  return (
    <Section title={t.competition.rules}>
      {field('periods', t.competition.periods)}
      {field('period_minutes', t.competition.periodMinutes)}
      {field('limit', full ? t.competition.foulLimit : t.competition.targetScore)}
      {field('forfeit', t.competition.forfeitScore)}
      <Notice kind="error" message={error} />
      {saved ? <Notice kind="success" message={t.common.saved} /> : null}
      <Button kind="secondary" label={t.common.save} busy={busy} onPress={save} />
    </Section>
  );
}
