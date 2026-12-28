// The scoresheet itself: scoreboard, players and capture buttons. Used both while
// playing and to correct a finished match; the caller decides what a capture does.
import * as Haptics from 'expo-haptics';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  History,
  Timer,
  Undo2,
  Users,
  type LucideIcon,
} from 'lucide-react-native';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Notice } from '@/components/ui';
import {
  activeEvents,
  alerts,
  isCoachFoul,
  isDoubleTap,
  isOut,
  lastUndoable,
  playerLine,
  teamFouls,
  teamScore,
  timeouts,
  type FoulType,
  type SheetEvent,
} from '@/features/scoresheet';
import type { Sheet, SheetPlayer } from '@/features/types';
import { t } from '@/i18n/es';
import { newId, nextSequence } from '@/lib/device';
import { byJersey } from '@/lib/validation';
import { fonts, radius, size, space, captureFontLimit } from '@/theme';
import { useColors } from '@/theme/context';

/** The player slot for baskets of someone who is not on the roster. */
const unknown = 'unknown';
/** 5x5 only: the sheet keeps the coach's technical fouls apart. */
const coach = 'coach';

function newEvent(fields: Omit<SheetEvent, 'id' | 'seq' | 'created_at'>): SheetEvent {
  return { ...fields, id: newId(), seq: nextSequence(), created_at: new Date().toISOString() };
}

export const periodName = (period: number, periods: number) => {
  if (period > periods) return t.sheet.overtime(period - periods);
  return periods === 1 ? t.sheet.regulation : t.sheet.period(period);
};

export function describeEvent(sheet: Sheet, event: SheetEvent) {
  const player = sheet.players.find((p) => p.player_id === event.player_id);
  const team = event.team_id === sheet.home.id ? sheet.home : sheet.away;
  if (event.kind === 'timeout') return { what: t.sheet.timeout, who: team.name };
  const nobody = isCoachFoul(event.foul_type) ? t.sheet.coach : t.sheet.unregistered;
  return {
    what:
      event.kind === 'foul'
        ? t.sheet.foulNames[event.foul_type ?? 'P']
        : t.sheet.points(event.points ?? 0),
    who: player ? `#${player.jersey} ${player.name}` : `${nobody} (${team.name})`,
  };
}

export function Board({
  sheet,
  events,
  present,
  onAdd,
  onUndo,
  status,
  below,
  footer,
}: {
  sheet: Sheet;
  events: SheetEvent[];
  /** Players to show; everyone when empty. */
  present: string[];
  onAdd: (events: SheetEvent[]) => void;
  /** Absent when there is nothing to undo. */
  onUndo?: () => void;
  status?: ReactNode;
  /** Scrolls with the players. */
  below?: ReactNode;
  /** Fixed under the capture buttons. */
  footer?: ReactNode;
}) {
  const colors = useColors();
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width > height && width >= 600;
  // With large system text a fixed scoreboard would leave no room for the players.
  const roomy = fontScale <= 1.3;
  const [team, setTeam] = useState(sheet.home.id);
  const [player, setPlayer] = useState<string>();
  const [period, setPeriod] = useState(() => Math.max(1, ...events.map((e) => e.period ?? 1)));
  const [history, setHistory] = useState(false);
  const [message, setMessage] = useState<string>();
  const [warned, setWarned] = useState<string>();
  const [otherFouls, setOtherFouls] = useState(false);
  const lastTap = useRef<{ key: string; at: number }>(undefined);

  const { modality, rules } = sheet;
  const appearing = new Set(events.map((event) => event.player_id));
  const roster = sheet.players
    .filter((p) => p.team_id === team)
    .filter((p) => present.length === 0 || present.includes(p.player_id) || appearing.has(p.player_id))
    .sort((a, b) => byJersey(a.jersey, b.jersey));
  const selected = roster.find((p) => p.player_id === player);
  const selectedName =
    player === unknown
      ? t.sheet.unregistered
      : player === coach
        ? t.sheet.coach
        : selected && `#${selected.jersey} ${selected.name}`;
  const timeout = timeouts(events, team, period, modality, rules);
  const points = modality === '3x3' ? [1, 2] : [1, 2, 3];

  const buzz = () =>
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);

  const add = (fields: Omit<SheetEvent, 'id' | 'seq' | 'created_at'>) => {
    const event = newEvent(fields);
    onAdd([event]);
    buzz();
    const { what, who } = describeEvent(sheet, event);
    setMessage(t.sheet.captured(what, who));
  };

  const capture = (value: number | null, foul?: FoulType) => {
    if (!selectedName) return;
    const key = `${team} ${player} ${value ?? foul}`;
    const at = Date.now();
    if (isDoubleTap(lastTap.current, key, at)) return;

    const id = player === unknown || player === coach ? null : player!;
    if (id && warned !== key && isOut(events, id, modality, rules)) {
      setWarned(key);
      setMessage(t.sheet.outWarning(selectedName));
      return;
    }
    lastTap.current = { key, at };
    setWarned(undefined);
    setOtherFouls(false);
    add({
      kind: value === null ? 'foul' : 'score',
      team_id: team,
      player_id: id,
      points: value,
      foul_type: value === null ? foul : undefined,
      period,
    });
  };

  const callTimeout = () => {
    const key = `${team} timeout`;
    const at = Date.now();
    if (isDoubleTap(lastTap.current, key, at)) return;
    lastTap.current = { key, at };
    add({ kind: 'timeout', team_id: team, period });
  };

  const pick = (next: string) => {
    setPlayer(next);
    setOtherFouls(false);
  };

  const undo = () => {
    const last = lastUndoable(events);
    onUndo?.();
    buzz();
    if (last) {
      const { what, who } = describeEvent(sheet, last);
      setMessage(t.sheet.undone(what, who));
    }
  };

  const scoreboard = (
    <View style={styles.scoreboard}>
      {[sheet.home, sheet.away].map((side) => {
        const active = side.id === team;
        const ink = { color: active ? colors.onPrimary : colors.text };
        const fouls = teamFouls(events, side.id, period, modality, rules);
        return (
          <Pressable
            key={side.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={`${side.name}, ${teamScore(events, side.id)}. ${t.sheet.teamFouls(fouls)}`}
            onPress={() => {
              setTeam(side.id);
              setPlayer(undefined);
              setOtherFouls(false);
              setHistory(false);
            }}
            style={({ pressed }) => [
              styles.side,
              { borderColor: colors.border, backgroundColor: colors.surface },
              active && { backgroundColor: colors.primary, borderColor: colors.primary },
              pressed && styles.pressed,
            ]}
          >
            <AppText variant="label" numberOfLines={2} style={ink}>
              {side.name}
            </AppText>
            <AppText variant="score" maxFontSizeMultiplier={captureFontLimit} style={ink}>
              {teamScore(events, side.id)}
            </AppText>
            <AppText variant="caption" style={ink}>
              {t.sheet.teamFouls(fouls)}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );

  const periods = (
    <View style={styles.row}>
      <IconButton label={`- ${t.sheet.period(period)}`} disabled={period <= 1} onPress={() => setPeriod(period - 1)}>
        <ChevronLeft size={size.icon} color={colors.text} />
      </IconButton>
      <AppText variant="label" style={styles.periodName}>
        {periodName(period, rules.periods)}
      </AppText>
      <IconButton label={`+ ${t.sheet.period(period)}`} onPress={() => setPeriod(period + 1)}>
        <ChevronRight size={size.icon} color={colors.text} />
      </IconButton>
    </View>
  );

  const notices = alerts(events, [sheet.home.id, sheet.away.id], period, modality, rules)
    // A tie only matters when the match could be ending.
    .filter((alert) => alert.kind !== 'tied' || period >= rules.periods)
    .map((alert) => {
      if (alert.kind === 'tied') return t.sheet.alerts.tied;
      const name = alert.team === sheet.home.id ? sheet.home.name : sheet.away.name;
      return alert.kind === 'team_fouls'
        ? t.sheet.alerts.team_fouls(name, alert.fouls)
        : t.sheet.alerts[alert.kind](name);
    });

  const players = (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {roster.map((p) => (
        <PlayerTile
          key={p.player_id}
          player={p}
          line={playerLine(events, p.player_id)}
          out={isOut(events, p.player_id, modality, rules)}
          selected={p.player_id === player}
          onPress={() => pick(p.player_id)}
        />
      ))}
      <OtherTile
        label={t.sheet.unregistered}
        selected={player === unknown}
        onPress={() => pick(unknown)}
      />
      {modality === '5x5' ? (
        <OtherTile label={t.sheet.coach} selected={player === coach} onPress={() => pick(coach)} />
      ) : null}
    </View>
  );

  const pad = (
    <View
      style={[
        styles.pad,
        { backgroundColor: colors.surface, borderColor: colors.divider },
        wide && styles.padWide,
      ]}
    >
      <AppText variant="label" accessibilityLiveRegion="polite" style={styles.center}>
        {message ?? (selectedName ? t.sheet.selected(selectedName) : t.sheet.pick)}
      </AppText>
      <View style={styles.row}>
        {player === coach ? (
          (['C', 'B'] as const).map((type) => (
            <CaptureButton
              key={type}
              label={t.sheet.foulButtons[type]}
              accessibilityLabel={t.sheet.foulNames[type]}
              disabled={false}
              onPress={() => capture(null, type)}
            />
          ))
        ) : otherFouls ? (
          <>
            {(['T', 'U', 'D'] as const).map((type) => (
              <CaptureButton
                key={type}
                small
                label={t.sheet.foulButtons[type]}
                accessibilityLabel={t.sheet.foulNames[type]}
                disabled={!selectedName}
                onPress={() => capture(null, type)}
              />
            ))}
            <CaptureButton
              small
              label={t.common.back}
              disabled={false}
              onPress={() => setOtherFouls(false)}
            />
          </>
        ) : (
          <>
            {points.map((value) => (
              <CaptureButton
                key={value}
                label={t.sheet.points(value)}
                disabled={!selectedName}
                onPress={() => capture(value)}
              />
            ))}
            <CaptureButton
              label={t.sheet.foul}
              disabled={!selectedName}
              onPress={() => capture(null, 'P')}
            />
            <CaptureButton
              small
              label={t.sheet.otherFoul}
              accessibilityLabel={t.sheet.otherFoulLabel}
              disabled={!selectedName}
              onPress={() => setOtherFouls(true)}
            />
          </>
        )}
      </View>
      <View style={styles.row}>
        <ToolButton icon={Undo2} label={t.sheet.undo} disabled={!onUndo} onPress={undo} />
        <ToolButton
          icon={Timer}
          label={t.sheet.timeoutButton(timeout.used, timeout.limit)}
          disabled={timeout.used >= timeout.limit}
          onPress={callTimeout}
        />
        <ToolButton
          icon={history ? Users : History}
          label={history ? t.sheet.hideHistory : t.sheet.history}
          onPress={() => setHistory(!history)}
        />
      </View>
      {footer}
    </View>
  );

  const header = (
    <View style={styles.header}>
      {scoreboard}
      {periods}
      {status}
    </View>
  );

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={[styles.screen, wide && styles.screenWide, { backgroundColor: colors.background }]}
    >
      <View style={styles.flex}>
        {/* Held sideways there is little height, so the scoreboard scrolls too. */}
        {wide || !roomy ? null : <View style={styles.fixed}>{header}</View>}
        <ScrollView style={styles.flex} contentContainerStyle={styles.body}>
          {wide || !roomy ? header : null}
          {notices.map((notice) => (
            <Notice key={notice} kind="warning" message={notice} />
          ))}
          {history ? <HistoryList sheet={sheet} events={events} onAdd={onAdd} /> : players}
          {below}
        </ScrollView>
      </View>
      {wide ? <ScrollView style={styles.side2}>{pad}</ScrollView> : pad}
    </SafeAreaView>
  );
}

function IconButton({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.icon,
        { borderColor: colors.border, backgroundColor: pressed ? colors.raised : colors.surface },
        disabled && styles.disabled,
      ]}
    >
      {children}
    </Pressable>
  );
}

const useTileWidth = () =>
  size.player * Math.min(Math.max(useWindowDimensions().fontScale, 1), captureFontLimit);

function OtherTile({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const tile = useTileWidth();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { width: tile, borderColor: colors.border, backgroundColor: colors.surface },
        selected && { backgroundColor: colors.primary, borderColor: colors.primary },
        pressed && styles.pressed,
      ]}
    >
      <AppText variant="label" style={[styles.center, selected && { color: colors.onPrimary }]}>
        {label}
      </AppText>
    </Pressable>
  );
}

function CaptureButton({
  label,
  accessibilityLabel,
  small,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  small?: boolean;

  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.capture,
        disabled
          ? { backgroundColor: colors.fillMuted, borderColor: colors.divider }
          : {
              backgroundColor: pressed ? colors.primaryPressed : colors.primary,
              borderColor: pressed ? colors.text : colors.primary,
            },
      ]}
    >
      <AppText
        variant={small ? 'label' : 'heading'}
        maxFontSizeMultiplier={captureFontLimit}
        style={[styles.center, { color: disabled ? colors.textMuted : colors.onPrimary }]}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

/** Undo, time-out and history. */
function ToolButton({
  icon: Icon,
  label,
  disabled = false,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  // Still readable when off: undo must be found at a glance.
  const ink = disabled ? colors.textMuted : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tool,
        {
          borderColor: disabled ? colors.divider : ink,
          backgroundColor: pressed ? colors.primarySoft : colors.surface,
        },
      ]}
    >
      <Icon size={size.icon} color={ink} />
      <AppText
        variant="caption"
        maxFontSizeMultiplier={captureFontLimit}
        style={[styles.center, { color: ink }]}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

function PlayerTile({
  player,
  line,
  out,
  selected,
  onPress,
}: {
  player: SheetPlayer;
  line: { points: number; fouls: number };
  out: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const ink = selected ? { color: colors.onPrimary } : null;
  const tile = useTileWidth();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${player.jersey} ${player.name}, ${t.sheet.line(line.points, line.fouls)}${out ? `, ${t.sheet.out}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { width: tile, borderColor: colors.border, backgroundColor: colors.surface },
        selected && { backgroundColor: colors.primary, borderColor: colors.primary },
        pressed && styles.pressed,
      ]}
    >
      <AppText variant="title" style={ink}>
        {player.jersey}
      </AppText>
      <AppText variant="caption" numberOfLines={2} style={[ink, styles.center]}>
        {player.name}
      </AppText>
      <AppText variant="caption" style={[ink, { fontFamily: fonts.bold }]}>
        {t.sheet.line(line.points, line.fouls)}
      </AppText>
      {out ? (
        <View style={[styles.out, { backgroundColor: colors.warningFill }]}>
          <CircleAlert size={size.icon} color={colors.onWarning} />
          <AppText variant="caption" style={{ color: colors.onWarning }}>
            {t.sheet.out}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

function HistoryList({
  sheet,
  events,
  onAdd,
}: {
  sheet: Sheet;
  events: SheetEvent[];
  onAdd: (events: SheetEvent[]) => void;
}) {
  const colors = useColors();
  const [assigning, setAssigning] = useState<string>();
  const active = activeEvents(events).reverse();
  if (active.length === 0) return <AppText muted>{t.sheet.noHistory}</AppText>;

  const remove = (event: SheetEvent) => newEvent({ kind: 'void', voided_event_id: event.id });

  return (
    <View style={styles.list}>
      {active.map((event) => {
        const { what, who } = describeEvent(sheet, event);
        const label = `${periodName(event.period ?? 1, sheet.rules.periods)} · ${what} · ${who}`;
        return (
          <View
            key={event.id}
            style={[styles.entry, { borderColor: colors.divider, backgroundColor: colors.surface }]}
          >
            <AppText variant="label">{label}</AppText>
            <Button kind="secondary" label={t.sheet.remove} onPress={() => onAdd([remove(event)])} />
            {!event.player_id &&
            event.kind !== 'timeout' &&
            !isCoachFoul(event.foul_type) &&
            assigning !== event.id ? (
              <Button kind="secondary" label={t.sheet.assign} onPress={() => setAssigning(event.id)} />
            ) : null}
            {assigning === event.id
              ? sheet.players
                  .filter((p) => p.team_id === event.team_id)
                  .sort((a, b) => byJersey(a.jersey, b.jersey))
                  .map((p) => (
                    <Button
                      key={p.player_id}
                      kind="secondary"
                      label={`#${p.jersey} ${p.name}`}
                      onPress={() => {
                        setAssigning(undefined);
                        onAdd([
                          remove(event),
                          newEvent({
                            kind: event.kind,
                            team_id: event.team_id,
                            player_id: p.player_id,
                            points: event.points,
                            foul_type: event.foul_type,
                            period: event.period,
                          }),
                        ]);
                      }}
                    />
                  ))
              : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  screenWide: { flexDirection: 'row' },
  flex: { flex: 1 },
  side2: { flex: 1 },
  header: { gap: space.sm },
  fixed: { padding: space.sm },
  scoreboard: { flexDirection: 'row', gap: space.sm },
  side: {
    flex: 1,
    alignItems: 'center',
    padding: space.sm,
    borderRadius: radius.card,
    borderWidth: 2,
  },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  periodName: { flex: 1, textAlign: 'center' },
  icon: {
    width: size.touch,
    height: size.touch,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
    borderWidth: 1,
  },
  body: { padding: space.sm, gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    width: size.player,
    minHeight: size.player,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xs,
    borderRadius: radius.card,
    borderWidth: 2,
  },
  out: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.xs,
    borderRadius: radius.pill,
  },
  pad: {
    gap: space.sm,
    padding: space.sm,
    borderTopWidth: 1,
  },
  padWide: { borderTopWidth: 0, borderLeftWidth: 1 },
  capture: {
    flex: 1,
    minHeight: size.capture,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
    borderWidth: 2,
  },
  tool: {
    flex: 1,
    minHeight: size.capture,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderRadius: radius.control,
    borderWidth: 2,
  },
  list: { gap: space.sm },
  entry: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 1,
  },
});
