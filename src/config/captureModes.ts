// captureModes.ts - The special capture modes in one list: used by the Scan sheet, the
// camera screen, the Toolbox and the guide. Name and description of a mode come from
// toolbox.tool.<mode> in the translations. What happens to the photos: services/scanModes.
import type { IconName } from '../components/Icon';
import type { ToolTint } from '../components/ui/ToolCard';
import type { ScanMode } from '../types/models';

export type SpecialMode = Exclude<ScanMode, 'document'>;

type ModeInfo = { icon: IconName; tint: ToolTint; steps: `scan.${SpecialMode}Steps` };

export const CAPTURE_MODES: Record<SpecialMode, ModeInfo> = {
  idCard: { icon: 'profile', tint: 'amber', steps: 'scan.idCardSteps' },
  passport: { icon: 'passport', tint: 'blue', steps: 'scan.passportSteps' },
  book: { icon: 'split', tint: 'teal', steps: 'scan.bookSteps' },
  receipt: { icon: 'receipt', tint: 'violet', steps: 'scan.receiptSteps' },
  whiteboard: { icon: 'board', tint: 'blue', steps: 'scan.whiteboardSteps' },
  businessCard: { icon: 'contactCard', tint: 'amber', steps: 'scan.businessCardSteps' },
};

export const SPECIAL_MODES = Object.keys(CAPTURE_MODES) as SpecialMode[];

export const isSpecialMode = (value: string): value is SpecialMode => value in CAPTURE_MODES;
