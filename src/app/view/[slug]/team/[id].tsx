import { useLocalSearchParams } from 'expo-router';
import { Badge, Empty, ListRow, Loaded, Screen, Section } from '@/components/ui';
import { publicTeam } from '@/features/api';
import { t } from '@/i18n/es';
import { useLoad } from '@/lib/hooks';
import { byJersey } from '@/lib/validation';

export default function PublicTeamScreen() {
  const { slug, id } = useLocalSearchParams<{ slug: string; id: string }>();
  const query = useLoad(() => publicTeam(slug, id), `${slug}/${id}`);

  return (
    <Screen title={query.data?.team.name} barTitle={t.players.title} onRefresh={query.reload}>
      <Loaded {...query}>
        {({ players }) => (
          <>
            <Section>
              {players.length === 0 ? <Empty message={t.players.empty} /> : null}
              {[...players]
                .sort((a, b) => byJersey(a.jersey_number, b.jersey_number))
                .map((player) => (
                  <ListRow
                    key={player.player_id}
                    leading={<Badge text={String(player.jersey_number)} />}
                    title={player.player_name}
                    subtitle={t.view.number(player.jersey_number)}
                  />
                ))}
            </Section>
          </>
        )}
      </Loaded>
    </Screen>
  );
}
