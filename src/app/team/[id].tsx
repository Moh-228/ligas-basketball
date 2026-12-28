import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { User, UserMinus } from 'lucide-react-native';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel } from '@/components/Panel';
import { PlayerStatsList } from '@/components/PlayerStatsList';
import { RemovableRow } from '@/components/RemovableRow';
import {
  AppText,
  Button,
  Empty,
  Field,
  ListRow,
  Loaded,
  Notice,
  Screen,
  Section,
} from '@/components/ui';
import {
  addPlayer,
  getLeague,
  getPlayerStats,
  getTeam,
  listPlayers,
  listRoster,
  photoUrls,
  removeFromTeam,
  uploadPhoto,
} from '@/features/api';
import type { Player, RosterEntry } from '@/features/types';
import { t } from '@/i18n/es';
import { useAction, useLoad } from '@/lib/hooks';
import { byJersey, isJerseyNumber } from '@/lib/validation';
import { colors, size } from '@/theme';

const fullName = (player: Player) => `${player.first_name} ${player.last_name}`.trim();

export default function TeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLoad(async () => {
    const team = await getTeam(id);
    const [league, roster, players, stats] = await Promise.all([
      getLeague(team.organization_id),
      listRoster(id),
      listPlayers(team.organization_id),
      getPlayerStats(team.division_id),
    ]);
    roster.sort((a, b) => byJersey(a.jersey_number, b.jersey_number));
    const urls = await photoUrls(
      roster.flatMap((entry) => (entry.players.photo_path ? [entry.players.photo_path] : [])),
    );
    return { team, league, roster, players, stats, urls };
  }, id);
  const [open, setOpen] = useState<string>();
  const { run, busy, error } = useAction();

  const choosePhoto = (org: string, entry: RosterEntry) =>
    void run(async () => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
      });
      const asset = result.assets?.[0];
      if (!asset) return;
      await uploadPhoto(org, entry.players.id, asset.uri, asset.mimeType ?? 'image/jpeg');
      await query.reload();
    });

  return (
    <Screen
      title={query.data?.team.name}
      barTitle={t.players.title}
      onRefresh={query.reload}
    >
      <Loaded {...query}>
        {({ team, league, roster, players, stats, urls }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          return (
            <>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              <Notice kind="error" message={error} />
              <Section>
                {roster.length === 0 ? <Empty message={t.players.empty} /> : null}
                {roster.map((entry) => {
                  const url = urls[entry.players.photo_path ?? ''];
                  const name = fullName(entry.players);
                  const row = {
                    title: name,
                    subtitle: `${t.players.number} ${entry.jersey_number}`,
                    leading: url ? (
                      <Image
                        source={{ uri: url }}
                        style={styles.avatar}
                        accessibilityLabel={t.players.photoOf(name)}
                      />
                    ) : (
                      <View style={styles.avatar}>
                        <User size={size.icon} color={colors.textMuted} />
                      </View>
                    ),
                  };
                  if (!canEdit) return <ListRow key={entry.id} {...row} />;
                  return (
                    <Fragment key={entry.id}>
                      <RemovableRow
                        {...row}
                        onPress={() => setOpen(entry.id)}
                        icon={UserMinus}
                        action={`${t.players.remove}: ${name}`}
                        warning={t.players.removeWarning}
                        busy={busy}
                        onRemove={() =>
                          void run(async () => {
                            await removeFromTeam(entry.id);
                            await query.reload();
                          })
                        }
                      />
                      <Panel
                        visible={open === entry.id}
                        title={name}
                        onClose={() => setOpen(undefined)}
                      >
                        <Notice kind="error" message={error} />
                        <Button
                          label={t.players.photo}
                          busy={busy}
                          onPress={() => choosePhoto(team.organization_id, entry)}
                        />
                        <AppText variant="caption" muted>
                          {t.players.photoNote}
                        </AppText>
                      </Panel>
                    </Fragment>
                  );
                })}
              </Section>
              <Section title={t.stats.title}>
                <PlayerStatsList
                  players={stats.players.filter((player) => player.team_id === team.id)}
                  modality={stats.modality}
                />
              </Section>
              {canEdit ? (
                <AddPlayer
                  teamId={team.id}
                  available={players.filter((p) => !roster.some((r) => r.players.id === p.id))}
                  onAdded={query.reload}
                />
              ) : null}
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}

function AddPlayer({
  teamId,
  available,
  onAdded,
}: {
  teamId: string;
  available: Player[];
  onAdded: () => Promise<void>;
}) {
  const [number, setNumber] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [search, setSearch] = useState('');
  const [invalid, setInvalid] = useState<{ number?: string; name?: string }>({});
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<string>();
  const { run, busy, error } = useAction();
  const term = search.trim().toLowerCase();
  const matches = term
    ? available.filter((p) => fullName(p).toLowerCase().includes(term)).slice(0, 5)
    : [];

  const submit = (existing?: string) => {
    const problems = {
      number: isJerseyNumber(number) ? undefined : t.players.invalidNumber,
      name: existing || firstName.trim() ? undefined : t.players.invalidName,
    };
    setInvalid(problems);
    setAdded(undefined);
    if (problems.number || problems.name) return;
    const chosen = available.find((p) => p.id === existing);
    const name = chosen ? fullName(chosen) : `${firstName} ${lastName}`.trim();
    void run(async () => {
      await addPlayer(teamId, number, existing ? { existing } : { firstName, lastName });
      setNumber('');
      setFirstName('');
      setLastName('');
      setSearch('');
      // The panel stays open for the next one.
      setAdded(name);
      await onAdded();
    });
  };

  return (
    <>
      <Button
        label={t.players.add}
        onPress={() => {
          setAdded(undefined);
          setOpen(true);
        }}
      />
      <Panel visible={open} title={t.players.add} onClose={() => setOpen(false)}>
      <Field
        label={t.players.number}
        value={number}
        onChangeText={setNumber}
        keyboardType="number-pad"
        maxLength={2}
        error={invalid.number}
      />
      <Field
        label={t.players.firstName}
        value={firstName}
        onChangeText={setFirstName}
        maxLength={60}
        error={invalid.name}
      />
      <Field label={t.players.lastName} value={lastName} onChangeText={setLastName} maxLength={60} />
      <Notice kind="error" message={error} />
      <Notice kind="success" message={added ? t.players.added(added) : undefined} />
      <Button label={t.players.add} busy={busy} onPress={() => submit()} />
      {available.length > 0 ? (
        <>
          <AppText variant="label">{t.players.existing}</AppText>
          <Field label={t.players.search} value={search} onChangeText={setSearch} />
          {matches.map((player) => (
            <ListRow key={player.id} title={fullName(player)} onPress={() => submit(player.id)} />
          ))}
        </>
      ) : null}
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: size.touch,
    height: size.touch,
    borderRadius: size.touch / 2,
    backgroundColor: colors.fillMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
