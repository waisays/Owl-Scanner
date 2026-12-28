// ContactScreen.tsx - Turns a scanned business card into a contact. Every page of the scan
// is one card: its text is read (once, on the phone), the details are sorted into fields
// the user can correct, then "Add to contacts" opens the phone's own contact form
// (Android) and "Share contact" sends a contact file. Works by hand too when nothing was read.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, View, type KeyboardTypeOptions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Screen } from '../../components/Screen';
import { TextField } from '../../components/TextField';
import * as documentsRepo from '../../db/documents';
import * as pagesRepo from '../../db/pages';
import { useTaskGate } from '../../hooks/useTaskGate';
import type { RootStackScreenProps } from '../../navigation/types';
import { hasContact, parseContact, type Contact } from '../../services/contact';
import { addToContacts, canAddToContacts, shareContact } from '../../services/contactShare';
import { pagesWithText } from '../../services/office';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord, Page } from '../../types/models';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { logError, userMessage } from '../../utils/errors';

const FIELDS: { key: keyof Contact; keyboard?: KeyboardTypeOptions }[] = [
  { key: 'name' },
  { key: 'jobTitle' },
  { key: 'company' },
  { key: 'phone', keyboard: 'phone-pad' },
  { key: 'phone2', keyboard: 'phone-pad' },
  { key: 'email', keyboard: 'email-address' },
  { key: 'website', keyboard: 'url' },
  { key: 'address' },
];

type CardEntry = { page: Page; contact: Contact };

const toEntries = (pages: Page[]): CardEntry[] => pages.map((page) => ({ page, contact: parseContact(page.ocrText ?? '') }));

export function ContactScreen({ route }: RootStackScreenProps<'Contact'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { documentId } = route.params;
  const { ensureTask, taskDone } = useTaskGate();
  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [entries, setEntries] = useState<CardEntry[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading');
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const started = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Reads cards that have no text yet; one task per run, cards already read are free. */
  const readCards = useCallback(
    async (current: DocumentRecord) => {
      if (!ensureTask()) return;
      setBusyMessage(t('scan.working'));
      try {
        const pages = await pagesWithText(current, (_step, done, total) => {
          if (mounted.current) setBusyMessage(t('office.reading', { done: done + 1, total }));
        });
        taskDone();
        if (mounted.current) setEntries(toEntries(pages));
      } catch (e) {
        logError('contact.read', e);
        showToast(userMessage(e), 'error');
        // Keep what was read before the problem.
        const pages = await pagesRepo.listPages(current.id).catch(() => null);
        if (pages && mounted.current) setEntries(toEntries(pages));
      } finally {
        if (mounted.current) setBusyMessage(null);
      }
    },
    [ensureTask, taskDone, t],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const found = await documentsRepo.getDocument(documentId);
        const pages = found?.kind === 'scan' ? await pagesRepo.listPages(documentId) : [];
        if (!mounted.current) return;
        if (!found || pages.length === 0) return setStatus('missing');
        setDoc(found);
        setEntries(toEntries(pages));
        setStatus('ready');
        if (pages.some((p) => p.ocrText === null)) await readCards(found);
      } catch (e) {
        logError('contact.load', e);
        showToast(userMessage(e), 'error');
        if (mounted.current) setStatus('missing');
      }
    })();
  }, [documentId, readCards]);

  const edit = (pageId: string, key: keyof Contact, value: string) =>
    setEntries((all) => all.map((e) => (e.page.id === pageId ? { ...e, contact: { ...e.contact, [key]: value } } : e)));

  const send = async (contact: Contact, toPhone: boolean) => {
    if (!hasContact(contact)) return showToast(t('contact.empty'), 'error');
    try {
      // No contacts app on this phone: the file can still go to any other app.
      if (toPhone && (await addToContacts(contact))) return;
      await shareContact(contact);
    } catch (e) {
      logError('contact.send', e);
      showToast(userMessage(e), 'error');
    }
  };

  if (status === 'missing') {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title={t('errors.notFound')} body={t('library.emptyBody')} />
      </Screen>
    );
  }

  const unread = entries.some((e) => e.page.ocrText === null);
  return (
    <Screen edges={['bottom']}>
      <AppText color="textMuted">{t('contact.hint')}</AppText>
      {doc && unread ? (
        <Button title={t('document.readText')} icon="text" variant="secondary" onPress={() => void readCards(doc)} />
      ) : null}
      {entries.map(({ page, contact }) => (
        <Card key={page.id} style={styles.card}>
          <Image
            source={{ uri: page.imageUri }}
            resizeMode="contain"
            style={[styles.image, { aspectRatio: page.width > 0 && page.height > 0 ? page.width / page.height : 1.6 }]}
            accessibilityLabel={t('toolbox.tool.businessCard.title')}
          />
          {page.ocrText !== null && !hasContact(contact) ? (
            <AppText variant="caption" color="textMuted">
              {t('ocr.emptyBody')}
            </AppText>
          ) : null}
          {FIELDS.map(({ key, keyboard }) => (
            <TextField
              key={key}
              label={t(`contact.${key}`)}
              value={contact[key]}
              onChangeText={(value) => edit(page.id, key, value)}
              keyboardType={keyboard}
              autoCapitalize={key === 'email' || key === 'website' ? 'none' : 'words'}
              autoCorrect={false}
            />
          ))}
          {canAddToContacts ? (
            <Button title={t('contact.add')} icon="contactCard" onPress={() => void send(contact, true)} />
          ) : null}
          <Button
            title={t('contact.share')}
            icon="share"
            variant={canAddToContacts ? 'secondary' : 'primary'}
            onPress={() => void send(contact, false)}
          />
        </Card>
      ))}
      <BusyOverlay visible={busyMessage !== null} message={busyMessage ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  card: { gap: spacing.md },
  image: { width: '100%', maxHeight: 220, borderRadius: radii.md, backgroundColor: colors.background },
}));
