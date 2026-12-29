// Turns the sheet into a PDF on the phone and hands it to the share menu, where
// it can be saved or sent.
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { Match, Sheet } from '@/features/types';
import { t } from '@/i18n/es';
import { scoresheetFileName, scoresheetHtml } from './scoresheetHtml';

/** US Letter, in points. */
const page = { width: 612, height: 792 };

export async function shareScoresheet(match: Match, sheet: Sheet) {
  const html = scoresheetHtml(match, sheet, Platform.OS === 'ios');
  // The browser has no files to share: its print window saves the PDF.
  if (Platform.OS === 'web') return Print.printAsync({ html });
  // The file is written again in the app's own folder: inside Expo Go, Android
  // does not let the one the printer makes be read for sharing.
  const { base64 } = await Print.printToFileAsync({ html, ...page, base64: true });
  const file = new File(Paths.cache, scoresheetFileName(match));
  file.create({ overwrite: true });
  await file.write(base64!, { encoding: 'base64' });
  if (!(await Sharing.isAvailableAsync())) throw new Error(t.pdf.unavailable);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
}
