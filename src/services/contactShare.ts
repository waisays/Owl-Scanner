// contactShare.ts - Hands a contact to the phone, without asking for access to the address book:
//   addToContacts  Android: opens the phone's own "new contact" form, already filled in;
//                  the user saves it there. false = no such app here, share the file instead.
//   shareContact   a contact file (.vcf) through the share sheet (iPhone: "Create contact")
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { AppError, logError } from '../utils/errors';
import { ensureDir } from '../utils/paths';
import { contactLabel, toVCard, type Contact } from './contact';
import { exportDir, safeFileName } from './pdf';
import { MIME, shareFile } from './share';

export const canAddToContacts = Platform.OS === 'android';

export async function addToContacts(contact: Contact): Promise<boolean> {
  if (!canAddToContacts) return false;
  try {
    // Loaded on demand: an older build without this module falls back to sharing.
    const { startActivityAsync } = await import('expo-intent-launcher');
    // Names of the extras: android.provider.ContactsContract.Intents.Insert
    const extra: Record<string, string> = {
      name: contact.name,
      company: contact.company,
      job_title: contact.jobTitle,
      phone: contact.phone,
      secondary_phone: contact.phone2,
      email: contact.email,
      postal: contact.address,
      notes: contact.website,
    };
    await startActivityAsync('android.intent.action.INSERT', {
      type: 'vnd.android.cursor.dir/raw_contact',
      extra: Object.fromEntries(Object.entries(extra).filter(([, value]) => value.trim() !== '')),
    });
    return true;
  } catch (e) {
    logError('contact.add', e);
    return false;
  }
}

export async function shareContact(contact: Contact): Promise<void> {
  const label = contactLabel(contact);
  let uri: string;
  try {
    const out = new File(ensureDir(exportDir()), safeFileName(label, 'vcf'));
    if (out.exists) out.delete();
    out.create();
    out.writeSync(toVCard(contact));
    uri = out.uri;
  } catch (e) {
    throw new AppError('errors.storage', e);
  }
  await shareFile(uri, MIME.vcard, label);
}
