import { router } from 'expo-router';
import { useState } from 'react';
import { MatchRow } from '@/components/matches';
import { Chips, Empty, Loaded, Notice, Screen, Section } from '@/components/ui';
import { heldMatches, listMatches } from '@/features/api';
import type { Match } from '@/features/types';
import { t } from '@/i18n/es';
import { isNetworkError } from '@/lib/errors';
import { useLoad } from '@/lib/hooks';
import { downloadMatches, request, useOffline } from '@/lib/offline';
import { useSession } from '@/lib/session';

type Filter = 'all' | 'upcoming' | 'done';

export default function MyMatches() {
  const [filter, setFilter] = useState<Filter>('all');
  const user = useSession().session?.user.id ?? '';
  const store = useOffline();
  const query = useLoad(async () => {
    try {
      const [matches, held] = await request(() => Promise.all([listMatches(), heldMatches()]));
      store.saveList(matches);
      void downloadMatches(store, matches, user);
      return { matches, held, offline: false };
    } catch (error) {
      const matches = store.list<Match[]>();
      if (!isNetworkError(error) || !matches) throw error;
      return { matches, held: [] as string[], offline: true };
    }
  }, user);

  return (
    <Screen title={t.tabs.matches} tabbed onRefresh={query.reload}>
      <Loaded {...query}>
        {({ matches, held, offline }) => {
          const open = matches.filter((m) => m.status === 'scheduled' || m.status === 'in_progress');
          // Most recent first.
          const done = matches.filter((m) => !open.includes(m)).reverse();
          const row = (match: Match) => {
            const state = store.view(match.match_id);
            const scorable = state.sheet?.writable && open.includes(match);
            const note = state.finishing
              ? t.sheet.finishedHere
              : state.pending > 0
                ? t.sheet.pending(state.pending)
                : state.problem || held.includes(match.match_id)
                  ? t.offline.review
                  : scorable
                    ? t.offline.ready
                    : null;
            return (
              <MatchRow
                key={match.match_id}
                match={match}
                showDivision
                note={note}
                // The match screen needs network; the sheet does not.
                onPress={
                  offline && state.sheet
                    ? () => router.push(`/sheet/${match.match_id}`)
                    : undefined
                }
              />
            );
          };
          return (
            <>
              <Notice kind="warning" message={offline ? t.offline.noConnection : undefined} />
              {matches.length === 0 ? (
                <Empty
                  message={t.matches.empty}
                  action={{
                    label: t.common.goToLeagues,
                    onPress: () => router.navigate('/leagues'),
                  }}
                />
              ) : null}
              {open.length > 0 && done.length > 0 ? (
                <Chips
                  label={t.matches.show}
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: t.matches.all },
                    { value: 'upcoming', label: t.matches.upcoming },
                    { value: 'done', label: t.matches.done },
                  ]}
                />
              ) : null}
              {open.length > 0 && (filter !== 'done' || done.length === 0) ? (
                <Section title={t.matches.upcoming}>{open.map(row)}</Section>
              ) : null}
              {done.length > 0 && (filter !== 'upcoming' || open.length === 0) ? (
                <Section title={t.matches.done}>{done.map(row)}</Section>
              ) : null}
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}
