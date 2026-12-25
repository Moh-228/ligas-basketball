import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { User } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PlayerStatsList } from '@/components/PlayerStatsList';
import {
  AppText,
  Button,
  ConfirmButton,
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
    <Screen>
      <Loaded {...query}>
        {({ team, league, roster, players, stats, urls }) => {
          const canEdit = league.role === 'organizer' && league.writable;
          return (
            <>
              <AppText variant="title">{team.name}</AppText>
              {league.writable ? null : <Notice kind="warning" message={t.common.readOnly} />}
              <Notice kind="error" message={error} />
              <Section>
                {roster.length === 0 ? <Empty message={t.players.empty} /> : null}
                {roster.map((entry) => {
                  const url = urls[entry.players.photo_path ?? ''];
                  const name = fullName(entry.players);
                  return (
                    <Section key={entry.id}>
                      <ListRow
                        title={name}
                        subtitle={`${t.players.number} ${entry.jersey_number}`}
                        leading={
                          url ? (
                            <Image
                              source={{ uri: url }}
                              style={styles.avatar}
                              accessibilityLabel={t.players.photoOf(name)}
                            />
                          ) : (
                            <View style={styles.avatar}>
                              <User size={size.icon} color={colors.textMuted} />
                            </View>
                          )
                        }
                        onPress={
                          canEdit
                            ? () => setOpen(open === entry.id ? undefined : entry.id)
                            : undefined
                        }
                      />
                      {open === entry.id && canEdit ? (
                        <Section>
                          <Button
                            kind="secondary"
                            label={t.players.photo}
                            busy={busy}
                            onPress={() => choosePhoto(team.organization_id, entry)}
                          />
                          <AppText variant="caption" muted>
                            {t.players.photoNote}
                          </AppText>
                          <ConfirmButton
                            label={t.players.remove}
                            warning={t.players.removeWarning}
                            busy={busy}
                            onConfirm={() =>
                              void run(async () => {
                                await removeFromTeam(entry.id);
                                await query.reload();
                              })
                            }
                          />
                        </Section>
                      ) : null}
                    </Section>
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
    if (problems.number || problems.name) return;
    void run(async () => {
      await addPlayer(teamId, number, existing ? { existing } : { firstName, lastName });
      setNumber('');
      setFirstName('');
      setLastName('');
      setSearch('');
      await onAdded();
    });
  };

  return (
    <Section title={t.players.add}>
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
    </Section>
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
