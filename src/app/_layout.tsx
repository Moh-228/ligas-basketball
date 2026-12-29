import {
  SourceSans3_400Regular,
  SourceSans3_600SemiBold,
  SourceSans3_700Bold,
  SourceSans3_800ExtraBold,
} from '@expo-google-fonts/source-sans-3';
import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ToastProvider } from '@/components/Toast';
import { AppText, Button, Screen } from '@/components/ui';
import { myAccount } from '@/features/api';
import { t } from '@/i18n/es';
import { useAutoSync } from '@/lib/offline';
import { SessionProvider, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

void SplashScreen.preventAutoHideAsync();

// What the navigators draw themselves, so no white shows between screens.
const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.divider,
  },
};

/** Without network nothing is known, and scoring goes on. */
function useDisabled(userId: string | undefined) {
  const [disabled, setDisabled] = useState(false);
  useEffect(() => {
    setDisabled(false);
    if (!userId) return;
    let current = true;
    const check = () =>
      void myAccount().then(
        (account) => current && setDisabled(account.disabled),
        () => undefined,
      );
    check();
    const listener = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => {
      current = false;
      listener.remove();
    };
  }, [userId]);
  return disabled;
}

function Navigator() {
  const { session, loading } = useSession();
  const [fontsLoaded, fontError] = useFonts({
    SourceSans3_400Regular,
    SourceSans3_600SemiBold,
    SourceSans3_700Bold,
    SourceSans3_800ExtraBold,
  });
  const ready = !loading && (fontsLoaded || Boolean(fontError));
  useAutoSync();
  const disabled = useDisabled(session?.user.id);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  if (session && disabled) {
    return (
      <Screen>
        <AppText variant="heading">{t.admin.disabledTitle}</AppText>
        <AppText muted>{t.admin.disabledHelp}</AppText>
        <Button label={t.account.signOut} onPress={() => void supabase.auth.signOut()} />
      </Screen>
    );
  }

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
      {/* Without redirectTo the router opens the first free file by name, which is privacy. */}
      <Stack.Protected guard={Boolean(session)} redirectTo={{ name: 'sign-in' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t.common.back }} />
        <Stack.Screen name="admin" options={{ title: t.admin.title }} />
        <Stack.Screen name="create-league" options={{ title: t.leagues.create }} />
        <Stack.Screen name="join" options={{ title: t.leagues.join }} />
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
        <Stack.Screen name="league/[id]/venues" options={{ title: t.venues.title }} />
        <Stack.Screen name="schedule/[id]" options={{ title: t.schedule.title }} />
        <Stack.Screen name="generate/[id]" options={{ title: t.schedule.generate }} />
        <Stack.Screen name="groups/[id]" options={{ title: t.groups.title }} />
        <Stack.Screen name="standings/[id]" options={{ title: t.standings.title }} />
        <Stack.Screen name="playoffs/[id]" options={{ title: t.playoffs.title }} />
        <Stack.Screen name="leaders/[id]" options={{ title: t.stats.leaders }} />
        <Stack.Screen name="match/[id]" options={{ title: t.matches.one }} />
        <Stack.Screen name="sheet/[id]" options={{ title: t.sheet.title }} />
      </Stack.Protected>
      {/* Open to everyone. */}
      <Stack.Screen name="privacy" options={{ title: t.privacy.title }} />
      <Stack.Screen name="view/index" options={{ title: t.view.title }} />
      <Stack.Screen name="view/[slug]/index" options={{ title: '' }} />
      <Stack.Screen name="view/[slug]/[division]" options={{ title: '' }} />
      <Stack.Screen name="view/[slug]/team/[id]" options={{ title: t.players.title }} />
    </Stack>
  );
}

/** Instead of a blank screen or an English error when a screen breaks. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <Screen>
      <AppText variant="heading">{t.crash.title}</AppText>
      <AppText muted>{t.crash.help}</AppText>
      <Button label={t.common.retry} onPress={() => void retry()} />
    </Screen>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SessionProvider>
        <ThemeProvider value={navigationTheme}>
          <StatusBar style="light" />
          <ToastProvider>
            <Navigator />
          </ToastProvider>
        </ThemeProvider>
      </SessionProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
