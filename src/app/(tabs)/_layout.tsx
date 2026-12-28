import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import { CalendarDays, CircleUser, Trophy, type LucideIcon } from 'lucide-react-native';
import { Platform, StyleSheet, View } from 'react-native';
import { useTabBar } from '@/components/ui';
import { t } from '@/i18n/es';
import { captureFontLimit, colors, fonts, radius, size, space, type } from '@/theme';

// Blur on iPhone only; Android gets a solid bar.
const blurred = Platform.OS === 'ios';

const icon =
  (Icon: LucideIcon) =>
  ({ color, focused }: { color: unknown; focused: boolean }) => (
    <View style={[styles.icon, focused && styles.focused]}>
      <Icon size={size.icon} color={String(color)} />
    </View>
  );

export default function TabsLayout() {
  const bar = useTabBar();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: [
          styles.bar,
          { height: bar.height, bottom: bar.offset },
          blurred ? null : { backgroundColor: colors.raised },
        ],
        tabBarBackground: blurred
          ? () => <BlurView tint="dark" intensity={60} style={[StyleSheet.absoluteFill, styles.blur]} />
          : undefined,
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: type.caption.fontSize },
        // The bar cannot grow without limit over the content.
        tabBarAllowFontScaling: bar.height < size.tabBar * captureFontLimit,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t.tabs.matches, tabBarIcon: icon(CalendarDays) }}
      />
      <Tabs.Screen name="leagues" options={{ title: t.tabs.leagues, tabBarIcon: icon(Trophy) }} />
      <Tabs.Screen
        name="account"
        options={{ title: t.tabs.account, tabBarIcon: icon(CircleUser) }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    marginHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.xs,
    borderTopWidth: 1,
    borderWidth: 1,
    borderColor: colors.divider,
    borderTopColor: colors.divider,
    borderRadius: radius.pill,
    backgroundColor: 'transparent',
    elevation: 0,
  },
  blur: { borderRadius: radius.pill, overflow: 'hidden' },
  icon: { paddingHorizontal: space.lg, borderRadius: radius.pill },
  focused: { backgroundColor: colors.primarySoft },
});
