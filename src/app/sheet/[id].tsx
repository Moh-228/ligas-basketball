import { useKeepAwake } from 'expo-keep-awake';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Moon, Sun } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Board } from '@/components/Board';
import { useConfirmable } from '@/components/Confirmable';
import {
  AppText,
  Button,
  CheckGroup,
  ConfirmButton,
  Field,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import {
  changeToForfeit,
  correctAttendance,
  correctMatch,
  getSheet,
  openSheet,
} from '@/features/api';
import type { OfflineStore } from '@/features/offline';
import {
  lastUndoable,
  playerLine,
  teamScore,
  teamsWithoutPlayers,
  type SheetEvent,
} from '@/features/scoresheet';
import type { Sheet, SheetClaim } from '@/features/types';
import { t } from '@/i18n/es';
import { deviceId, newId, nextSequence } from '@/lib/device';
import { errorMessage, isNetworkError } from '@/lib/errors';
import { useAction, useLoad } from '@/lib/hooks';
import { request, useOffline } from '@/lib/offline';
import { saveSunMode, storedSunMode } from '@/lib/sunMode';
import { byJersey } from '@/lib/validation';
import { dark, fonts, radius, size, space, sun } from '@/theme';
import { ThemeContext } from '@/theme/context';

const isOpen = (sheet: Sheet) => sheet.status === 'scheduled' || sheet.status === 'in_progress';

/** The sheet has its own light mode, chosen with a button that is always in the top bar. */
export default function SheetScreen() {
  const [light, setLight] = useState(storedSunMode);
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      // Other screens stay dark, also the ones opened from here.
      return () => setFocused(false);
    }, []),
  );
  const colors = light ? sun : dark;
  const Icon = light ? Moon : Sun;

  return (
    <ThemeContext.Provider value={colors}>
      <Stack.Screen
        options={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.primary,
          headerTitleStyle: { fontFamily: fonts.bold, color: colors.text },
          contentStyle: { backgroundColor: colors.background },
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={light ? t.sheet.darkModeLabel : t.sheet.sunModeLabel}
              onPress={() => {
                setLight(!light);
                saveSunMode(!light);
              }}
              style={({ pressed }) => [
                styles.mode,
                { borderColor: colors.border },
                pressed && { backgroundColor: colors.raised },
              ]}
            >
              <Icon size={size.icon} color={colors.text} />
              <AppText
                variant="label"
                maxFontSizeMultiplier={1.4}
                style={{ color: colors.text }}
              >
                {light ? t.sheet.darkMode : t.sheet.sunMode}
              </AppText>
            </Pressable>
          ),
        }}
      />
      {focused ? <StatusBar style={light ? 'dark' : 'light'} /> : null}
      <SheetContent />
    </ThemeContext.Provider>
  );
}

function SheetContent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useKeepAwake();
  const store = useOffline();
  const query = useLoad(async () => {
    try {
      // Send first, so the server's copy already has it.
      if (store.view(id).unsent) await store.sync(id);
      const mark = store.mark();
      const sheet = await request(() => getSheet(id));
      store.save(sheet, mark);
      const claim =
        sheet.writable && isOpen(sheet) && !store.view(id).finishing
          ? await request(() => openSheet(id, deviceId()))
          : null;
      return { sheet, claim, offline: false };
    } catch (error) {
      const sheet = store.view(id).sheet;
      if (!sheet || !isNetworkError(error)) throw error;
      return { sheet, claim: null, offline: true };
    }
  }, id);

  // The sheet uses the whole screen, so loading states get their own.
  if (!query.data) {
    return (
      <Screen>
        <Loaded {...query}>{() => null}</Loaded>
      </Screen>
    );
  }
  const { sheet, claim, offline } = query.data;
  // The stored copy moves on when something is sent from this phone.
  const state = store.view(sheet.match_id);
  const status = state.sheet?.status ?? sheet.status;

  if (claim && !claim.mine) {
    return <Busy sheet={sheet} claim={claim} store={store} reload={query.reload} />;
  }
  if (sheet.writable && (state.finishing || (isOpen(sheet) && status === 'finished'))) {
    return <Finished match={sheet.match_id} store={store} />;
  }
  if (sheet.writable && isOpen(sheet)) {
    return <Live key={sheet.match_id} sheet={sheet} store={store} reload={query.reload} />;
  }
  if (sheet.status === 'finished' && sheet.organizer && sheet.writable && !offline) {
    return <Correction sheet={sheet} reload={query.reload} />;
  }
  return <BoxScore sheet={sheet} />;
}

/** What the person should know about captures the server set aside or refused. */
function ProblemNotice({ match, store }: { match: string; store: OfflineStore }) {
  const problem = store.view(match).problem;
  if (!problem) return null;
  const text = [
    problem.held > 0 ? t.offline.held(problem.held) : null,
    problem.rejected > 0 ? t.sheet.rejected(problem.rejected) : null,
    problem.error ? errorMessage(problem.error) : null,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <View style={{ gap: space.xs }}>
      <Notice kind="warning" message={text} />
      <Button kind="secondary" label={t.offline.dismiss} onPress={() => store.dismissProblem(match)} />
    </View>
  );
}

function Finished({ match, store }: { match: string; store: OfflineStore }) {
  const state = store.view(match);
  const { run, busy, error } = useAction();
  return (
    <Screen>
      <AppText variant="title">
        {state.finishing ? t.sheet.finishedHere : t.sheet.finished}
      </AppText>
      {state.finishing ? (
        <>
          <Notice kind="warning" message={t.sheet.finishedHelp} />
          {state.pending > 0 ? <AppText>{t.sheet.pending(state.pending)}</AppText> : null}
          <Notice kind="error" message={error} />
          <Button label={t.sheet.send} busy={busy} onPress={() => void run(() => store.sync(match))} />
          <Button
            kind="secondary"
            label={t.sheet.keepScoring}
            onPress={() => store.setFinishing(match, false)}
          />
        </>
      ) : null}
      <Button kind="secondary" label={t.sheet.back} onPress={() => router.back()} />
    </Screen>
  );
}

function Busy({
  sheet,
  claim,
  store,
  reload,
}: {
  sheet: Sheet;
  claim: SheetClaim;
  store: OfflineStore;
  reload: () => Promise<void>;
}) {
  const { run, busy, error } = useAction();
  const last = claim.last_sync_at
    ? t.sheet.lastSync(
        new Date(claim.last_sync_at).toLocaleTimeString('es-MX', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      )
    : t.sheet.neverSync;

  return (
    <Screen>
      <AppText variant="title">{`${sheet.home.name} vs ${sheet.away.name}`}</AppText>
      <Notice kind="warning" message={t.sheet.busy(claim.holder || t.scorers.noName)} />
      <AppText>{last}</AppText>
      <ProblemNotice match={sheet.match_id} store={store} />
      <Notice kind="error" message={error} />
      {claim.can_take_over ? (
        <ConfirmButton
          label={t.sheet.takeOver}
          warning={t.sheet.takeOverWarning}
          busy={busy}
          onConfirm={() =>
            void run(async () => {
              await openSheet(sheet.match_id, deviceId(), true);
              await reload();
            })
          }
        />
      ) : null}
    </Screen>
  );
}

function Attendance({
  sheet,
  initial,
  title = t.sheet.who,
  help = t.sheet.whoHelp,
  actions,
}: {
  sheet: Sheet;
  initial: string[];
  title?: string;
  help?: string;
  actions: (present: string[]) => ReactNode;
}) {
  const [present, setPresent] = useState(initial);
  const empty = teamsWithoutPlayers(sheet);

  return (
    <Screen>
      <Section title={title}>
        <AppText muted>{help}</AppText>
        {[sheet.home, sheet.away].map((team) => (
          <CheckGroup
            key={team.id}
            label={team.name}
            values={present}
            onChange={setPresent}
            options={sheet.players
              .filter((p) => p.team_id === team.id)
              .sort((a, b) => byJersey(a.jersey, b.jersey))
              .map((p) => ({ value: p.player_id, label: `#${p.jersey} ${p.name}` }))}
          />
        ))}
      </Section>
      {empty.length > 0 ? (
        <Section>
          {empty.map((team) => (
            <Section key={team.id}>
              <Notice kind="warning" message={t.sheet.noPlayers(team.name)} />
              {sheet.organizer ? (
                <Button
                  kind="secondary"
                  label={t.sheet.register(team.name)}
                  onPress={() => router.push(`/team/${team.id}`)}
                />
              ) : null}
            </Section>
          ))}
          {sheet.organizer ? null : <AppText>{t.sheet.askOrganizer}</AppText>}
          <AppText muted>{empty.length === 2 ? t.sheet.needPlayers : t.sheet.oneTeamEmpty}</AppText>
        </Section>
      ) : null}
      {actions(present)}
    </Screen>
  );
}

function Live({
  sheet,
  store,
  reload,
}: {
  sheet: Sheet;
  store: OfflineStore;
  reload: () => Promise<void>;
}) {
  const match = sheet.match_id;
  const { events, attendance, pending, problem } = store.view(match);
  const [editingPlayers, setEditingPlayers] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [tied, setTied] = useState(false);

  // Anything set aside may mean another phone holds the match now.
  const held = problem?.held ?? 0;
  const seen = useRef(held);
  useEffect(() => {
    if (held > seen.current) void reload();
    seen.current = held;
  }, [held, reload]);

  // Without network it stays on the phone and goes out later.
  const send = () => void store.sync(match).catch(() => undefined);

  const add = (added: SheetEvent[]) => {
    store.add(match, added);
    setFinishing(false);
    setTied(false);
    send();
  };

  const undo = () => {
    const last = lastUndoable(events);
    if (!last) return;
    add([
      {
        id: newId(),
        seq: nextSequence(),
        created_at: new Date().toISOString(),
        kind: 'void',
        voided_event_id: last.id,
      },
    ]);
  };

  if ((attendance.length === 0 && events.length === 0) || editingPlayers) {
    return (
      <Attendance
        // Start over when players are registered, so they come in checked.
        key={sheet.players.length}
        sheet={sheet}
        initial={attendance.length > 0 ? attendance : sheet.players.map((p) => p.player_id)}
        actions={(players) =>
          // Starting with nobody would only show this screen again.
          sheet.players.length > 0 ? (
            <Button
              label={t.sheet.start}
              onPress={() => {
                store.setAttendance(match, players);
                setEditingPlayers(false);
                send();
              }}
            />
          ) : null
        }
      />
    );
  }

  const home = teamScore(events, sheet.home.id);
  const away = teamScore(events, sheet.away.id);
  const result = `${sheet.home.name} ${home} – ${away} ${sheet.away.name}`;

  const finish = () => {
    setFinishing(false);
    if (home === away) return setTied(true);
    store.setFinishing(match, true);
    send();
  };

  return (
    <Board
      sheet={sheet}
      events={events}
      present={attendance}
      onAdd={add}
      onUndo={lastUndoable(events) ? undo : undefined}
      status={
        <View style={{ gap: space.xs }}>
          <AppText variant="caption" muted accessibilityLiveRegion="polite">
            {pending === 0 ? t.sheet.synced : t.sheet.pending(pending)}
          </AppText>
          <ProblemNotice match={match} store={store} />
          {pending > 0 ? <Button kind="secondary" label={t.sheet.send} onPress={send} /> : null}
        </View>
      }
      below={
        <Button
          kind="secondary"
          label={t.sheet.players}
          onPress={() => setEditingPlayers(true)}
        />
      }
      footer={
        <>
          <Notice kind="error" message={tied ? t.errors.tied : undefined} />
          {finishing ? (
            <>
              <Notice kind="warning" message={t.sheet.finishWarning(result)} />
              <Button label={`${t.common.confirm}: ${t.sheet.finish}`} onPress={finish} />
              <Button kind="secondary" label={t.common.cancel} onPress={() => setFinishing(false)} />
            </>
          ) : (
            <Button kind="secondary" label={t.sheet.finish} onPress={() => setFinishing(true)} />
          )}
        </>
      }
    />
  );
}

function Correction({ sheet, reload }: { sheet: Sheet; reload: () => Promise<void> }) {
  // Each tap is one group, so undo takes back exactly what the last tap did.
  const [draft, setDraft] = useState<SheetEvent[][]>([]);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [editingPlayers, setEditingPlayers] = useState(false);
  const { attempt, busy, error, warning, clear } = useConfirmable();
  // Its own, so the warning shows next to the buttons that are further down.
  const forfeit = useConfirmable();

  const known = new Set(sheet.events.map((event) => event.id));
  const events = [...sheet.events, ...draft.flat().filter((event) => !known.has(event.id))];
  const score = (list: SheetEvent[]) => [
    teamScore(list, sheet.home.id),
    teamScore(list, sheet.away.id),
  ];
  const [homeBefore, awayBefore] = score(sheet.events);
  const [homeAfter, awayAfter] = score(events);
  const describe = (home?: number, away?: number) =>
    `${sheet.home.name} ${home} – ${away} ${sheet.away.name}`;

  const withReason = (
    action: (confirmed: boolean) => Promise<void>,
    start: typeof attempt = attempt,
  ) => {
    if (!reason.trim()) return setProblem(t.sheet.needReason);
    setProblem(undefined);
    setSaved(false);
    clear();
    forfeit.clear();
    void start(async (confirmed) => {
      await action(confirmed);
      await reload();
    });
  };

  const savePlayers = (players: string[]) =>
    withReason(async () => {
      await correctAttendance(sheet.match_id, sheet.revision, players, reason.trim());
      setReason('');
      setEditingPlayers(false);
      setSaved(true);
    });

  const save = () =>
    withReason(async (confirmed) => {
      await correctMatch(sheet.match_id, sheet.revision, draft.flat(), reason.trim(), confirmed);
      setDraft([]);
      setReason('');
      setSaved(true);
    });

  if (editingPlayers) {
    // Whoever has a basket or a foul played, marked or not.
    const played = [
      ...new Set([
        ...sheet.attendance,
        ...sheet.events.flatMap((event) => (event.player_id ? [event.player_id] : [])),
      ]),
    ];
    return (
      <Attendance
        sheet={sheet}
        initial={played}
        title={t.sheet.correctPlayers}
        help={t.sheet.correctPlayersHelp}
        actions={(players) => (
          <Section>
            <Field label={t.sheet.reason} value={reason} onChangeText={setReason} maxLength={200} />
            <Notice kind="warning" message={problem} />
            <Notice kind="error" message={error} />
            <Button label={t.sheet.savePlayers} busy={busy} onPress={() => savePlayers(players)} />
            <Button
              kind="secondary"
              label={t.common.cancel}
              onPress={() => {
                setProblem(undefined);
                setEditingPlayers(false);
              }}
            />
          </Section>
        )}
      />
    );
  }

  return (
    <Board
      sheet={sheet}
      events={events}
      present={[]}
      onAdd={(added) => {
        clear();
        setDraft((old) => [...old, added]);
        setSaved(false);
      }}
      onUndo={
        draft.length > 0
          ? () => {
              clear();
              setDraft((old) => old.slice(0, -1));
            }
          : undefined
      }
      status={<Notice kind="warning" message={t.sheet.correcting} />}
      below={
        <Section>
          <AppText>{t.sheet.before(describe(homeBefore, awayBefore))}</AppText>
          <AppText variant="label">{t.sheet.after(describe(homeAfter, awayAfter))}</AppText>
          {Math.sign(homeBefore! - awayBefore!) !== Math.sign(homeAfter! - awayAfter!) ? (
            <Notice kind="warning" message={t.sheet.winnerChanges} />
          ) : null}
          <Field label={t.sheet.reason} value={reason} onChangeText={setReason} maxLength={200} />
          <Notice kind="warning" message={problem} />
          <Notice kind="error" message={error} />
          {saved ? <Notice kind="success" message={t.common.saved} /> : null}
          {warning}
          {draft.length > 0 ? (
            <>
              <Button label={t.sheet.saveCorrection} busy={busy} onPress={save} />
              <Button
                kind="secondary"
                label={t.sheet.discard}
                onPress={() => {
                  clear();
                  setDraft([]);
                }}
              />
            </>
          ) : null}
          <Button
            kind="secondary"
            label={t.sheet.correctPlayers}
            onPress={() => {
              setSaved(false);
              setEditingPlayers(true);
            }}
          />
          <AppText variant="heading">{t.sheet.toForfeit}</AppText>
          {(
            [
              [t.matches.absent(sheet.home.name), true, false],
              [t.matches.absent(sheet.away.name), false, true],
              [t.matches.bothAbsent, true, true],
            ] as const
          ).map(([label, home, away]) => (
            <ConfirmButton
              key={label}
              label={label}
              warning={t.sheet.toForfeitWarning}
              busy={busy || forfeit.busy}
              onConfirm={() =>
                withReason(async (confirmed) => {
                  await changeToForfeit(
                    sheet.match_id,
                    sheet.revision,
                    home,
                    away,
                    reason.trim(),
                    confirmed,
                  );
                  router.back();
                }, forfeit.attempt)
              }
            />
          ))}
          <Notice kind="warning" message={problem} />
          {forfeit.warning}
          <Notice kind="error" message={forfeit.error} />
        </Section>
      }
    />
  );
}

function BoxScore({ sheet }: { sheet: Sheet }) {
  return (
    <Screen>
      <AppText variant="title">
        {`${sheet.home.name} ${teamScore(sheet.events, sheet.home.id)} – ${teamScore(sheet.events, sheet.away.id)} ${sheet.away.name}`}
      </AppText>
      <Notice kind="warning" message={t.sheet.readOnly} />
      {[sheet.home, sheet.away].map((team) => (
        <Section key={team.id} title={team.name}>
          {sheet.players
            .filter(
              (p) =>
                p.team_id === team.id &&
                (sheet.attendance.length === 0 || sheet.attendance.includes(p.player_id)),
            )
            .sort((a, b) => byJersey(a.jersey, b.jersey))
            .map((p) => {
              const line = playerLine(sheet.events, p.player_id);
              return (
                <ListRow
                  key={p.player_id}
                  title={`#${p.jersey} ${p.name}`}
                  subtitle={t.sheet.line(line.points, line.fouls)}
                />
              );
            })}
        </Section>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mode: {
    minHeight: size.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
});
