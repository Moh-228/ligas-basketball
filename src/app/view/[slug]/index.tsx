import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Empty, ListRow, Loaded, Screen, Section } from '@/components/ui';
import { publicDivisions, publicLeague } from '@/features/api';
import { follow, unfollow } from '@/features/publicView';
import { t } from '@/i18n/es';
import { followedLeagues, saveFollowed } from '@/lib/followed';
import { useLoad } from '@/lib/hooks';

export default function PublicLeague() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useLoad(async () => {
    const [league, divisions] = await Promise.all([publicLeague(slug), publicDivisions(slug)]);
    if (league) saveFollowed(follow(followedLeagues(), { slug, name: league.name }));
    divisions.sort((a, b) =>
      `${a.competition} ${a.category} ${a.branch}`.localeCompare(
        `${b.competition} ${b.category} ${b.branch}`,
        'es',
      ),
    );
    return { league, divisions };
  }, slug);

  return (
    <Screen>
      <Loaded {...query}>
        {({ league, divisions }) =>
          league ? (
            <>
              <Stack.Screen options={{ title: league.name }} />
              <AppText variant="title">{league.name}</AppText>
              <Section>
                {divisions.length === 0 ? <Empty message={t.view.noDivisions} /> : null}
                {divisions.map((division) => (
                  <ListRow
                    key={division.division_id}
                    title={`${division.category} · ${t.competition.branches[division.branch]}`}
                    subtitle={`${division.competition} · ${division.modality}`}
                    onPress={() => router.push(`/view/${slug}/${division.division_id}`)}
                  />
                ))}
              </Section>
              <Button
                kind="secondary"
                label={t.view.forget}
                onPress={() => {
                  saveFollowed(unfollow(followedLeagues(), slug));
                  router.back();
                }}
              />
            </>
          ) : (
            <Empty message={t.view.notFound} />
          )
        }
      </Loaded>
    </Screen>
  );
}
