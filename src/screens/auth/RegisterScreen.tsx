// RegisterScreen.tsx - Create a free account: name, email, password (with a strength
// hint), and two required confirmations: terms of use + privacy policy, and age 16+.
// After sign-up the server sends a verification email and App.tsx shows the verify screen.
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { TextField, type TextFieldHandle } from '../../components/TextField';
import { LEGAL_URLS } from '../../config/brand';
import { currentLanguage } from '../../i18n';
import type { AuthScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { openWebPage } from '../../services/links';
import { useAuthStore } from '../../store/authStore';
import { colors, makeStyles, radii, spacing } from '../../theme';
import {
  authErrorMessage,
  isValidEmail,
  passwordProblem,
  passwordStrength,
  STRENGTH_KEYS,
} from '../../utils/authForms';
import { AuthLayout, AuthNoticeBox } from './AuthLayout';

const STRENGTH_COLORS = ['danger', 'warning', 'secondary', 'success'] as const;

export function RegisterScreen({ navigation }: AuthScreenProps<'Register'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const register = useAuthStore((s) => s.register);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [age, setAge] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; consent?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<TextFieldHandle>(null);
  const passwordRef = useRef<TextFieldHandle>(null);
  const strength = passwordStrength(password);

  const submit = async () => {
    if (busy) return;
    const pwProblem = passwordProblem(password);
    const next = {
      name: name.trim() ? undefined : t('auth.errors.nameRequired'),
      email: isValidEmail(email) ? undefined : t('auth.errors.emailInvalid'),
      password: pwProblem ? t(pwProblem) : undefined,
      consent: terms && age ? undefined : t('auth.errors.acceptTerms'),
    };
    setErrors(next);
    if (next.name || next.email || next.password || next.consent) return;
    setBusy(true);
    setError(null);
    try {
      await register({ email, password, name, language: currentLanguage() });
      successFeedback();
    } catch (e) {
      setError(authErrorMessage(e, 'register'));
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t('auth.register.title')} compact>
      {error ? <AuthNoticeBox message={error} tone="danger" /> : null}
      <TextField
        label={t('auth.name')}
        value={name}
        onChangeText={setName}
        error={errors.name}
        autoComplete="name"
        textContentType="name"
        maxLength={100}
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
      />
      <TextField
        ref={emailRef}
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <View style={styles.gapSm}>
        <TextField
          ref={passwordRef}
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          error={errors.password}
          password
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
        />
        {password ? (
          <View style={styles.strengthRow} accessible accessibilityLabel={t(`auth.strength.${STRENGTH_KEYS[strength]}`)}>
            {STRENGTH_KEYS.map((key, i) => (
              <View
                key={key}
                style={[styles.bar, { backgroundColor: i <= strength ? colors[STRENGTH_COLORS[strength]] : colors.border }]}
              />
            ))}
            <AppText variant="caption" color="textMuted">
              {t(`auth.strength.${STRENGTH_KEYS[strength]}`)}
            </AppText>
          </View>
        ) : null}
        <AppText variant="caption" color="textFaint">
          {t('auth.strength.hint')}
        </AppText>
      </View>
      {/* The documents the first checkbox accepts (public pages, src/config/brand.ts). */}
      <View style={styles.legal}>
        <AppText variant="caption" color="secondary" accessibilityRole="link" onPress={() => void openWebPage(LEGAL_URLS.terms)}>
          {t('about.terms')}
        </AppText>
        <AppText variant="caption" color="secondary" accessibilityRole="link" onPress={() => void openWebPage(LEGAL_URLS.privacy)}>
          {t('about.privacy')}
        </AppText>
      </View>
      <Check checked={terms} onToggle={() => setTerms(!terms)} label={t('auth.register.terms')} />
      <Check checked={age} onToggle={() => setAge(!age)} label={t('auth.register.age')} />
      {errors.consent ? (
        <AppText variant="caption" color="danger">
          {errors.consent}
        </AppText>
      ) : null}
      <Button title={t('auth.register.submit')} loading={busy} onPress={() => void submit()} />
      <Button
        title={t('auth.register.haveAccount')}
        variant="ghost"
        onPress={() => navigation.replace('Login', { email: email.trim() })}
      />
    </AuthLayout>
  );
}

function Check({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  const styles = useStyles();
  return (
    <PressableScale
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={styles.check}
    >
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked ? <Icon name="check" size={16} color={colors.onAccent} strokeWidth={3} /> : null}
      </View>
      <AppText style={styles.flex}>{label}</AppText>
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  legal: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  flex: { flex: 1 },
  gapSm: { gap: spacing.sm },
  strengthRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  bar: { flex: 1, height: 6, borderRadius: radii.pill },
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  box: {
    width: 26,
    height: 26,
    borderRadius: radii.sm,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
}));
