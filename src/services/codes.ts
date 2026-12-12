// codes.ts - QR code and barcode helpers for the code reader (expo-camera reads the codes
// live and from saved pictures; it works in Expo Go and in our own builds).
//   classifyCode  turns raw code text into something useful: link, Wi-Fi, e-mail, phone,
//                 SMS, map location, contact card, or plain text / product number
//   readCodesFromImage  finds codes in a picture from the gallery
//   actionUrl     the URL that "Open" should launch for a code, if any
import { scanFromURLAsync, type BarcodeType } from 'expo-camera';
import { AppError } from '../utils/errors';

/** Every format expo-camera can read. */
export const CODE_TYPES: BarcodeType[] = [
  'qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93',
  'codabar', 'itf14', 'pdf417', 'aztec', 'datamatrix',
];

export type CodeKind = 'url' | 'wifi' | 'email' | 'phone' | 'sms' | 'geo' | 'contact' | 'product' | 'text';

export type ParsedCode = {
  kind: CodeKind;
  /** The raw text inside the code. */
  data: string;
  /** Short human-readable summary (link, network name, number ...). */
  summary: string;
  /** Wi-Fi details when kind = 'wifi'. */
  wifi?: { ssid: string; password: string; security: string };
};

/** Reads one field of a "WIFI:T:WPA;S:name;P:pass;;" string (backslash escapes allowed). */
function wifiField(data: string, key: string): string {
  const m = new RegExp(`(?:^|;|:)${key}:((?:\\\\.|[^;])*)`).exec(data);
  return m ? m[1].replace(/\\(.)/g, '$1') : '';
}

export function classifyCode(raw: string, format = ''): ParsedCode {
  const data = raw.trim();
  const lower = data.toLowerCase();
  if (/^https?:\/\//i.test(data) || /^www\.[^\s]+\.[a-z]{2,}/i.test(data)) {
    return { kind: 'url', data, summary: data.replace(/^https?:\/\//i, '') };
  }
  if (lower.startsWith('wifi:')) {
    const wifi = { ssid: wifiField(data, 'S'), password: wifiField(data, 'P'), security: wifiField(data, 'T') || 'nopass' };
    return { kind: 'wifi', data, summary: wifi.ssid, wifi };
  }
  if (lower.startsWith('mailto:') || lower.startsWith('matmsg:')) {
    const address = lower.startsWith('mailto:') ? data.slice(7).split('?')[0] : wifiField(data, 'TO');
    return { kind: 'email', data, summary: address };
  }
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(data)) return { kind: 'email', data: `mailto:${data}`, summary: data };
  if (lower.startsWith('tel:')) return { kind: 'phone', data, summary: data.slice(4) };
  if (lower.startsWith('smsto:') || lower.startsWith('sms:')) {
    return { kind: 'sms', data, summary: data.split(':')[1] ?? data };
  }
  if (lower.startsWith('geo:')) return { kind: 'geo', data, summary: data.slice(4).split('?')[0] };
  if (lower.startsWith('begin:vcard') || lower.startsWith('mecard:')) {
    const fn = /(?:^|\n)FN:(.*)/i.exec(data)?.[1] ?? /N:([^;]*)/i.exec(data)?.[1] ?? '';
    return { kind: 'contact', data, summary: fn.trim() };
  }
  // Retail barcodes (EAN/UPC) carry only digits: show them as a product number.
  if (format !== 'qr' && /^\d{6,14}$/.test(data)) return { kind: 'product', data, summary: data };
  return { kind: 'text', data, summary: data.split(/\r?\n/)[0] };
}

/** URL for the system to open, or null when the code has nothing to open. */
export function actionUrl(code: ParsedCode): string | null {
  switch (code.kind) {
    case 'url':
      return /^https?:\/\//i.test(code.data) ? code.data : `https://${code.data}`;
    case 'email':
    case 'phone':
    case 'geo':
      return code.data;
    case 'sms': {
      const [, number = '', body = ''] = code.data.split(':');
      return `sms:${number}${body ? `?body=${encodeURIComponent(body)}` : ''}`;
    }
    case 'product':
      // A plain web search: free, no API key, the user sees where it goes.
      return `https://www.google.com/search?q=${encodeURIComponent(code.data)}`;
    default:
      return null;
  }
}

/** Codes found in a saved picture (may be empty). */
export async function readCodesFromImage(uri: string): Promise<ParsedCode[]> {
  try {
    const found = await scanFromURLAsync(uri, CODE_TYPES);
    return found.map((r) => classifyCode(r.data, r.type));
  } catch (e) {
    throw new AppError('errors.codeRead', e);
  }
}
