import { BebasNeue_400Regular } from '@expo-google-fonts/bebas-neue';
import {
  SourceSans3_400Regular,
  SourceSans3_600SemiBold,
  SourceSans3_700Bold,
} from '@expo-google-fonts/source-sans-3';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { t } from '@/i18n/es';
import { SessionProvider, useSession } from '@/lib/session';
import { colors, fonts } from '@/theme';

void SplashScreen.preventAutoHideAsync();

function Navigator() {
  const { session, loading } = useSession();
  const [fontsLoaded, fontError] = useFonts({
    BebasNeue_400Regular,
    SourceSans3_400Regular,
    SourceSans3_600SemiBold,
    SourceSans3_700Bold,
  });
  const ready = !loading && (fontsLoaded || Boolean(fontError));

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.primary,
        headerTitleStyle: { fontFamily: fonts.bold, color: colors.text },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(session)}>
        <Stack.Screen name="index" options={{ title: t.leagues.title }} />
        <Stack.Screen name="create-league" options={{ title: t.leagues.create }} />
        <Stack.Screen name="join" options={{ title: t.leagues.join }} />
        <Stack.Screen name="account" options={{ title: t.account.title }} />
        <Stack.Screen name="league/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="league/[id]/categories" options={{ title: t.league.categories }} />
        <Stack.Screen name="league/[id]/scorers" options={{ title: t.league.scorers }} />
        <Stack.Screen
          name="league/[id]/new-competition"
          options={{ title: t.league.newCompetition }}
        />
        <Stack.Screen name="competition/[id]" options={{ title: '' }} />
        <Stack.Screen name="division/[id]" options={{ title: t.teams.title }} />
        <Stack.Screen name="team/[id]" options={{ title: t.players.title }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <Navigator />
    </SessionProvider>
  );
}
