// ForgotPasswordScreen.tsx - Asks the server to email a password-reset link. The answer is
// the same whether or not the email has an account (no account guessing). The link opens
// PocketBase's own reset page; afterwards the user logs in with the new password.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button';
import { TextField } from '../../components/TextField';
import type { AuthScreenProps } from '../../navigation/types';
import { requestPasswordReset } from '../../services/auth';
import { successFeedback } from '../../services/haptics';
import { authErrorMessage, isValidEmail } from '../../utils/authForms';
import { AuthLayout, AuthNoticeBox } from './AuthLayout';

export function ForgotPasswordScreen({ navigation, route }: AuthScreenProps<'ForgotPassword'>) {
  const { t } = useTranslation();
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (!isValidEmail(email)) {
      setEmailError(t('auth.errors.emailInvalid'));
      return;
    }
    setEmailError(null);
    setError(null);
    setBusy(true);
    try {
      await requestPasswordReset(email);
      successFeedback();
      setSent(true);
    } catch (e) {
      setError(authErrorMessage(e, 'other'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t('auth.forgot.title')} subtitle={t('auth.forgot.body')} compact>
      {sent ? <AuthNoticeBox message={t('auth.forgot.sent')} /> : null}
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
        returnKeyType="send"
        onSubmitEditing={() => void submit()}
      />
      <Button title={t('auth.forgot.submit')} icon="mail" loading={busy} onPress={() => void submit()} />
      <Button title={t('auth.forgot.back')} variant="ghost" onPress={() => navigation.navigate('Login', { email: email.trim() })} />
    </AuthLayout>
  );
}
