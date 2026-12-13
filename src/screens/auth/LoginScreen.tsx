// LoginScreen.tsx - Email + password login. Checks the form first, then calls the auth
// store (which locks the button for a while after repeated wrong passwords). Server
// problems (offline, timeout) show a clear message and the button simply retries.
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button';
import { TextField, type TextFieldHandle } from '../../components/TextField';
import type { AuthScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { useAuthStore } from '../../store/authStore';
import { authErrorMessage, isValidEmail } from '../../utils/authForms';
import { AuthLayout, AuthNoticeBox } from './AuthLayout';

export function LoginScreen({ navigation, route }: AuthScreenProps<'Login'>) {
  const { t } = useTranslation();
  const login = useAuthStore((s) => s.login);
  const notice = useAuthStore((s) => s.notice);
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextFieldHandle>(null);

  const submit = async () => {
    if (busy) return;
    const emailOk = isValidEmail(email);
    setEmailError(emailOk ? null : t('auth.errors.emailInvalid'));
    if (!emailOk || !password) return;
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      successFeedback();
      // App.tsx switches to the main app (or the verify screen) on its own.
    } catch (e) {
      setError(authErrorMessage(e, 'login'));
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t('auth.login.title')} compact>
      {notice && !error ? <AuthNoticeBox message={t(`auth.notice.${notice}`)} /> : null}
      {error ? <AuthNoticeBox message={error} tone="danger" /> : null}
      <TextField
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        error={emailError}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        password
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      <Button title={t('auth.login.submit')} loading={busy} disabled={!email || !password} onPress={() => void submit()} />
      <Button
        title={t('auth.login.forgot')}
        variant="ghost"
        onPress={() => navigation.navigate('ForgotPassword', { email: email.trim() })}
      />
      <Button title={t('auth.login.noAccount')} variant="ghost" onPress={() => navigation.replace('Register')} />
    </AuthLayout>
  );
}
