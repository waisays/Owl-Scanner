// TranslateScreen.tsx - Translates text the owl has read (passed in as a route param)
// on the device with ML Kit. The user picks "from" and "to" languages (remembered for
// next time), can swap them, and can copy or share the translation.
import { useLayoutEffect, useState } from 'react';
import { Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { EmptyState } from '../../components/EmptyState';
import { FullAppCard } from '../../components/FullAppCard';
import { Screen } from '../../components/Screen';
import type { RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { defaultTranslatePair } from '../../services/languageDefaults';
import {
  isRtlLanguage,
  isTranslateAvailable,
  TRANSLATE_LANGUAGES,
  translateText,
  type TranslateLanguageCode,
} from '../../services/translate';
import { useSettingsStore } from '../../store/settingsStore';
import { showToast } from '../../store/toastStore';
import { spacing, makeStyles } from '../../theme';
import { logError, userMessage } from '../../utils/errors';
import { useTaskGate } from '../../hooks/useTaskGate';

type Picker = 'from' | 'to' | null;

export function TranslateScreen({ navigation, route }: RootStackScreenProps<'Translate'>) {
  const styles = useStyles();
  const { text } = route.params;
  const { t, i18n } = useTranslation();
  const { ensureTask, taskDone } = useTaskGate();
  // Until the user picks a pair, translate into the app language (see languageDefaults.ts).
  const fallbackPair = defaultTranslatePair(i18n.language, TRANSLATE_LANGUAGES);
  const from = useSettingsStore((s) => s.translateFrom) ?? fallbackPair.from;
  const to = useSettingsStore((s) => s.translateTo) ?? fallbackPair.to;
  const setPair = useSettingsStore((s) => s.setTranslatePair);
  const [picker, setPicker] = useState<Picker>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ text: string; lang: TranslateLanguageCode } | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t('translate.title') });
  }, [navigation, t]);

  const languageName = (code: TranslateLanguageCode) => t(`translate.lang.${code}`);

  const choices = (current: TranslateLanguageCode): Choice<TranslateLanguageCode>[] =>
    TRANSLATE_LANGUAGES.map((code) => ({
      key: code,
      label: languageName(code),
      icon: 'globe',
      selected: code === current,
    }));

  const pick = (code: TranslateLanguageCode) => {
    if (picker === 'from') setPair(code, code === to ? from : to);
    else if (picker === 'to') setPair(code === from ? to : from, code);
    setResult(null);
  };

  const run = async () => {
    if (from === to) {
      showToast(t('translate.sameLanguage'), 'info');
      return;
    }
    if (!ensureTask()) return;
    setProgress({ done: 0, total: 1 });
    try {
      const translated = await translateText(text, from, to, (done, total) => setProgress({ done, total }));
      setResult({ text: translated, lang: to });
      taskDone();
      successFeedback();
    } catch (e) {
      logError('translate.run', e);
      showToast(userMessage(e), 'error');
    } finally {
      setProgress(null);
    }
  };

  const copy = async () => {
    if (!result) return;
    try {
      await Clipboard.setStringAsync(result.text);
      successFeedback();
      showToast(t('ocr.copied'), 'success');
    } catch (e) {
      logError('translate.copy', e);
      showToast(userMessage(e), 'error');
    }
  };

  const share = async () => {
    if (!result) return;
    try {
      await Share.share({ message: result.text });
    } catch (e) {
      logError('translate.share', e);
      showToast(userMessage(e), 'error');
    }
  };

  if (text.trim().length === 0) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title={t('translate.title')} body={t('translate.emptyText')} />
      </Screen>
    );
  }

  const translateReady = isTranslateAvailable();

  return (
    <Screen edges={['bottom']}>
      {!translateReady ? (
        <>
          <FullAppCard feature={t('translate.title')} compact />
          {/* Fallback: hand the text to any translator app installed on the phone. */}
          <Button
            title={t('translate.shareToApp')}
            icon="share"
            variant="secondary"
            onPress={() =>
              void Share.share({ message: text }).catch((e: unknown) => {
                logError('translate.shareOriginal', e);
                showToast(userMessage(e), 'error');
              })
            }
          />
        </>
      ) : null}
      <View style={styles.pair}>
        <View style={styles.side}>
          <AppText variant="label" color="textMuted">
            {t('translate.from')}
          </AppText>
          <Chip label={languageName(from)} icon="globe" onPress={() => setPicker('from')} />
        </View>
        <Chip
          label={t('translate.swap')}
          icon="translate"
          color="secondary"
          onPress={() => {
            setPair(to, from);
            setResult(null);
          }}
        />
        <View style={styles.side}>
          <AppText variant="label" color="textMuted">
            {t('translate.to')}
          </AppText>
          <Chip label={languageName(to)} icon="globe" onPress={() => setPicker('to')} />
        </View>
      </View>

      <Button
        title={t('translate.start')}
        icon="translate"
        onPress={() => void run()}
        loading={progress !== null}
        disabled={!translateReady}
      />
      <AppText variant="caption" color="textFaint">
        {t('translate.firstUseNote')}
      </AppText>

      {result ? (
        <Animated.View entering={FadeInDown.duration(300)} style={styles.block}>
          <View style={styles.resultHeader}>
            <AppText variant="subheading" style={styles.flex}>
              {t('translate.result')}
            </AppText>
            <Chip label={t('ocr.copy')} icon="copy" onPress={() => void copy()} />
            <Chip label={t('ocr.share')} icon="share" onPress={() => void share()} />
          </View>
          <Card>
            <AppText
              variant="body"
              selectable
              style={{ writingDirection: isRtlLanguage(result.lang) ? 'rtl' : 'ltr' }}
            >
              {result.text}
            </AppText>
          </Card>
        </Animated.View>
      ) : null}

      <View style={styles.block}>
        <AppText variant="subheading">{t('translate.original')}</AppText>
        <Card>
          <AppText variant="body" color="textMuted" selectable numberOfLines={result ? 8 : undefined}>
            {text}
          </AppText>
        </Card>
      </View>

      <ChoiceSheet
        visible={picker !== null}
        title={picker === 'from' ? t('translate.pickFrom') : t('translate.pickTo')}
        choices={choices(picker === 'from' ? from : to)}
        onSelect={pick}
        onClose={() => setPicker(null)}
      />
      <BusyOverlay
        visible={progress !== null}
        message={progress ? t('translate.working', { done: progress.done, total: progress.total }) : ''}
      />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  pair: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, flexWrap: 'wrap' },
  side: { gap: spacing.xs },
  block: { gap: spacing.md },
  resultHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
}));
