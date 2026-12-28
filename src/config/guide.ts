// guide.ts - The in-app guide: every feature with its steps. Steps are templates
// (guide.step.*) filled with the app's OWN button and tool names, so the guide always
// matches what the user sees, in every language. `open` is where "Try it" leads.
import type { TFunction } from 'i18next';
import type { IconName } from '../components/Icon';
import { CAPTURE_MODES, SPECIAL_MODES, type SpecialMode } from './captureModes';
import type en from '../i18n/locales/en.json';

type ToolKey = keyof typeof en.toolbox.tool;

export type GuideTarget =
  | 'scan' | SpecialMode | 'library' | 'toolbox' | 'settings' | 'vault' | 'trash' | 'codes'
  | 'merge' | 'split' | 'protect' | 'numbers' | 'compress' | 'arrange' | 'stamp';

export type GuideItem = { id: string; icon: IconName; title: string; about: string; steps: string[]; open: GuideTarget };
export type GuideGroup = { title: string; items: GuideItem[] };

/** Builds the guide in the active language. */
export function buildGuide(t: TFunction): GuideGroup[] {
  const tool = (key: ToolKey) => ({ title: t(`toolbox.tool.${key}.title`), about: t(`toolbox.tool.${key}.desc`) });
  const step = (name: keyof typeof en.guide.step, item = ''): string => t(`guide.step.${name}`, { item });
  const fromToolbox = (key: ToolKey) => step('toolbox', tool(key).title);
  const pdfTool = (key: 'split' | 'protect' | 'numbers' | 'compress' | 'arrange' | 'stamp', icon: IconName, last: 'finish' | 'share' = 'finish'): GuideItem => ({
    id: key,
    icon,
    ...tool(key),
    steps: [fromToolbox(key), step('pickOne'), step('set', t(`pdfTool.${key}.action`)), step(last)],
    open: key,
  });
  /** A tool that only needs a document and then opens the share sheet. */
  const oneTap = (key: ToolKey, icon: IconName, last: 'share' | null = 'share'): GuideItem => ({
    id: key,
    icon,
    ...tool(key),
    steps: [fromToolbox(key), step('pickOne'), ...(last ? [step(last)] : [])],
    open: 'toolbox',
  });
  const save = step('save', t('review.save'));

  return [
    {
      title: t('toolbox.sectionImport'),
      items: [
        { id: 'scan', icon: 'scanFrame', ...tool('scan'), steps: [step('eye', t('scan.start')), step('edges'), save], open: 'scan' },
        ...SPECIAL_MODES.map((mode) => ({
          id: mode,
          icon: CAPTURE_MODES[mode].icon,
          ...tool(mode),
          steps: [
            step('eye', tool(mode).title),
            t(CAPTURE_MODES[mode].steps),
            save,
            ...(mode === 'businessCard' ? [step('tap', t('contact.make')), t('contact.hint')] : []),
          ],
          open: mode,
        })),
        { id: 'photos', icon: 'image', ...tool('photos'), steps: [step('eye', t('scan.modeImport')), step('edges'), save], open: 'scan' },
        { id: 'files', icon: 'file', ...tool('files'), steps: [step('eye', t('scan.modeFile')), step('pickFile')], open: 'scan' },
        { id: 'codes', icon: 'qr', ...tool('codes'), steps: [fromToolbox('codes'), t('codes.hint')], open: 'codes' },
      ],
    },
    {
      title: t('toolbox.sectionConvert'),
      items: [
        { ...oneTap('picturesPdf', 'image'), steps: [fromToolbox('picturesPdf'), step('pickPictures'), step('edges'), step('save', t('review.createPdf')), step('share')] },
        oneTap('sharePdf', 'share'),
        oneTap('images', 'image', null),
        oneTap('longImage', 'list'),
        oneTap('word', 'word'),
        oneTap('excel', 'sheet'),
        oneTap('slides', 'slides'),
        oneTap('textFile', 'text'),
        { ...oneTap('print', 'print', null), steps: [fromToolbox('print'), step('pickOne'), step('printer')] },
      ],
    },
    {
      title: t('toolbox.sectionEdit'),
      items: [
        { id: 'sign', icon: 'pen', ...tool('sign'), steps: [fromToolbox('sign'), step('pickOne'), t('sign.drawTitle'), t('sign.dragHint'), step('tap', t('sign.action'))], open: 'toolbox' },
        { id: 'redact', icon: 'redact', ...tool('redact'), steps: [fromToolbox('redact'), step('pickOne'), t('redact.intro'), step('tap', t('redact.action')), t('redact.original')], open: 'toolbox' },
        { id: 'editPages', icon: 'edit', ...tool('editPages'), steps: [step('holdPage', t('document.editPage')), step('set', t('editor.save'))], open: 'library' },
        { id: 'smartErase', icon: 'eraser', title: t('editor.smartErase'), about: t('editor.eraseHint'), steps: [step('holdPage', t('document.editPage')), step('tap', t('editor.toolErase')), step('set', t('editor.erase')), step('tap', t('editor.save'))], open: 'library' },
        { id: 'improve', icon: 'sparkle', title: t('editor.improveAll'), about: t('editor.improveAbout'), steps: [step('holdPage', t('document.editPage')), step('tap', `${t('editor.toolFilter')} > ${t('editor.filterAuto')}`), step('tap', t('editor.lookAll')), t('editor.improveMenu', { menu: t('document.more'), item: t('editor.improveAll') })], open: 'library' },
        pdfTool('compress', 'compress'),
        { id: 'merge', icon: 'merge', ...tool('merge'), steps: [fromToolbox('merge'), step('pickMany'), step('tap', t('pdfTool.merge.action'))], open: 'merge' },
        { ...pdfTool('split', 'split'), steps: [fromToolbox('split'), step('pickOne'), step('set', t('pdfTool.split.action'))] },
        { ...pdfTool('arrange', 'sort'), steps: [fromToolbox('arrange'), step('pickOne'), step('set', t('pdfTool.arrange.action'))] },
        pdfTool('stamp', 'text'),
        pdfTool('numbers', 'list'),
        pdfTool('protect', 'lock', 'share'),
      ],
    },
    {
      title: t('toolbox.sectionSmart'),
      items: [
        { id: 'readText', icon: 'text', ...tool('readText'), steps: [fromToolbox('readText'), step('pickOne'), t('ocr.editHint')], open: 'toolbox' },
        { id: 'translate', icon: 'translate', ...tool('translate'), steps: [t('toolbox.translateHint'), step('set', t('translate.start')), t('translate.firstUseNote')], open: 'toolbox' },
      ],
    },
    {
      title: t('tabs.library'),
      items: [
        { id: 'search', icon: 'search', title: t('guide.searchTitle'), about: t('guide.searchAbout'), steps: [step('search'), step('readFirst', tool('readText').title)], open: 'library' },
        { id: 'select', icon: 'check', title: t('guide.selectTitle'), about: t('guide.selectAbout'), steps: [step('holdDocument')], open: 'library' },
        { id: 'vault', icon: 'lock', title: t('vault.title'), about: t('vault.profileHint'), steps: [t('vault.emptyBody'), step('profile', t('vault.title'))], open: 'vault' },
        { id: 'appLock', icon: 'lock', title: t('lock.setting'), about: t('lock.settingHint'), steps: [step('profile', t('settings.title')), step('switchOn', t('lock.setting'))], open: 'settings' },
        { id: 'trash', icon: 'trash', title: t('trash.title'), about: t('trash.intro', { days: 30 }), steps: [step('profile', t('trash.title')), step('tap', t('trash.restore'))], open: 'trash' },
        { id: 'language', icon: 'globe', title: t('settings.language'), about: t('settings.appearance'), steps: [step('profile', t('settings.title'))], open: 'settings' },
      ],
    },
  ];
}
