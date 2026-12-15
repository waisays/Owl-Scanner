// AuthStack.tsx - Navigator for the signed-out state: welcome, log in, register and
// password reset. App.tsx renders it instead of RootStack until a session exists.
import { NavigationContainer, DarkTheme, DefaultTheme, type Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { WelcomeScreen } from '../screens/auth/WelcomeScreen';
import { useLayoutDirection } from '../i18n/direction';
import { colors, getThemeName } from '../theme';
import type { AuthStackParamList } from './types';

const Stack = createNativeStackNavigator<AuthStackParamList>();

function authTheme(): Theme {
  const base = getThemeName() === 'dark' ? DarkTheme : DefaultTheme;
  return { ...base, colors: { ...base.colors, primary: colors.accent, background: colors.background, card: colors.background, text: colors.text } };
}

export function AuthStack() {
  // The header, back arrow and push animation follow the language direction (RTL in ar/ur).
  const direction = useLayoutDirection();
  return (
    <NavigationContainer theme={authTheme()} direction={direction}>
      <Stack.Navigator
        screenOptions={{
          headerTransparent: true,
          title: '',
          headerTintColor: colors.accent,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
          animation: direction === 'rtl' ? 'slide_from_left' : 'slide_from_right',
        }}
      >
        <Stack.Screen name="Welcome" component={WelcomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
