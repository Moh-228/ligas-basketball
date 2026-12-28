import { useLocalSearchParams } from 'expo-router';
import { AppText, Empty, ListRow, Loaded, Screen, Section } from '@/components/ui';
import { publicTeam } from '@/features/api';
import { t } from '@/i18n/es';
import { useLoad } from '@/lib/hooks';
import { byJersey } from '@/lib/validation';

export default function PublicTeamScreen() {
  const { slug, id } = useLocalSearchParams<{ slug: string; id: string }>();
  const query = useLoad(() => publicTeam(slug, id), `${slug}/${id}`);

  return (
    <Screen>
      <Loaded {...query}>
        {({ team, players }) => (
          <>
            <AppText variant="title">{team.name}</AppText>
            <Section>
              {players.length === 0 ? <Empty message={t.players.empty} /> : null}
              {[...players]
                .sort((a, b) => byJersey(a.jersey_number, b.jersey_number))
                .map((player) => (
                  <ListRow
                    key={player.player_id}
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
