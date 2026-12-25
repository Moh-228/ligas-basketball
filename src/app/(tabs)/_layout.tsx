import { Tabs } from 'expo-router';
import { CalendarDays, CircleUser, Trophy } from 'lucide-react-native';
import { t } from '@/i18n/es';
import { colors, fonts, size } from '@/theme';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { fontFamily: fonts.bold, color: colors.text },
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.divider },
        tabBarLabelStyle: { fontFamily: fonts.semibold },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t.tabs.matches,
          tabBarIcon: ({ color }) => <CalendarDays size={size.icon} color={String(color)} />,
        }}
      />
      <Tabs.Screen
        name="leagues"
        options={{
          title: t.tabs.leagues,
          headerTitle: t.leagues.title,
          tabBarIcon: ({ color }) => <Trophy size={size.icon} color={String(color)} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: t.tabs.account,
          headerTitle: t.account.title,
          tabBarIcon: ({ color }) => <CircleUser size={size.icon} color={String(color)} />,
        }}
      />
    </Tabs>
  );
}
