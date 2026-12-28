import { router, useLocalSearchParams } from 'expo-router';
import { CreditCard, ListChecks, MapPin, Trophy, Users } from 'lucide-react-native';
import { Share } from 'react-native';
import { Tile, Tiles } from '@/components/Tiles';
import { AppText, Button, Empty, ListRow, Loaded, Notice, Screen, Section } from '@/components/ui';
import { getLeague, getSubscription, listCompetitions } from '@/features/api';
import type { Subscription } from '@/features/types';
import { t } from '@/i18n/es';
import { useLoad } from '@/lib/hooks';
import { formatDate } from '@/lib/validation';
import { colors, size } from '@/theme';

function describe({ status, trial_ends_at, grace_ends_at, current_period_end }: Subscription) {
  const end =
    status === 'trial' ? trial_ends_at : status === 'grace' ? grace_ends_at : current_period_end;
  const label = t.league.status[status];
  return end && status !== 'expired' ? `${label} · ${t.league.until} ${formatDate(end)}` : label;
}

export default function LeagueHome() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const league = await getLeague(id);
    const [competitions, subscription] = await Promise.all([
      listCompetitions(id),
      league.role === 'organizer' ? getSubscription(id) : null,
    ]);
    return { league, competitions, subscription };
  }, id);

  return (
    <Screen title={query.data?.league.name} onRefresh={query.reload}>
      <Loaded {...query}>
        {({ league, competitions, subscription }) => {
          const organizer = league.role === 'organizer';
          return (
            <>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              <Section title={t.league.competitions}>
                {competitions.length === 0 ? <Empty message={t.league.noCompetitions} /> : null}
                {competitions.map((competition) => (
                  <ListRow
                    key={competition.id}
                    leading={<Trophy size={size.icon} color={colors.textMuted} />}
                    title={competition.name}
                    subtitle={`${t.competition.kinds[competition.kind]} · ${competition.modality}`}
                    onPress={() => router.push(`/competition/${competition.id}`)}
                  />
                ))}
                {organizer && league.writable ? (
                  <Button
                    label={t.league.newCompetition}
                    onPress={() => router.push(`/league/${id}/new-competition`)}
                  />
                ) : null}
              </Section>
              <Tiles>
                <Tile
                  icon={ListChecks}
                  wide={!organizer}
                  title={t.league.categories}
                  onPress={() => router.push(`/league/${id}/categories`)}
                />
                {organizer ? (
                  <>
                    <Tile
                      icon={MapPin}
                      title={t.venues.title}
                      onPress={() => router.push(`/league/${id}/venues`)}
                    />
                    <Tile
                      icon={Users}
                      wide
                      title={t.league.scorers}
                      onPress={() => router.push(`/league/${id}/scorers`)}
                    />
                  </>
                ) : null}
                {subscription ? (
                  <Tile
                    icon={CreditCard}
                    wide
                    title={t.league.subscription}
                    subtitle={describe(subscription)}
                  />
                ) : null}
              </Tiles>
              <Section>
                <AppText muted>{t.view.publicLink(league.slug)}</AppText>
                <Button
                  kind="secondary"
                  label={t.view.share}
                  onPress={() =>
                    // Without a share sheet, the link is still written above.
                    void Share.share({
                      message: t.view.shareMessage(league.name, league.slug),
                    }).catch(() => undefined)
                  }
                />
              </Section>
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}
