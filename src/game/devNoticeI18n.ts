export type DevNoticeLocale = 'en' | 'tl' | 'id' | 'sg' | 'km' | 'zh-TW';

export const DEFAULT_DEV_NOTICE_LOCALE: DevNoticeLocale = 'en';
export const DEV_NOTICE_COUNTDOWN_SEC = 30;
export const DEV_NOTICE_TUTORIAL_SWITCH_AT_SEC = 10;
export const DEV_NOTICE_ACKNOWLEDGED_STORAGE_KEY = 'brakeless_dev_notice_acknowledged_v1';

export interface DevNoticeCopy {
  code: DevNoticeLocale;
  /** Label shown in the top-left language button and menu */
  languageName: string;
  /** Secondary native label shown in the dropdown list */
  nativeName: string;
  eyebrow: string;
  heading: string;
  paragraphOne: string;
  paragraphTwo: string;
  vibeHeading: string;
  vibeBody: string;
  tutorialEyebrow: string;
  tutorialHeading: string;
  tutorialTips: readonly [string, string];
  tutorialWaitHint: string;
  continueReady: string;
  continueWaiting: string; // Use {s} token for seconds remaining
  waitHint: string; // Use {s} token for seconds remaining
  readyHint: string;
  translateButtonAria: string;
  languageMenuHeading: string;
}

export const DEV_NOTICE_LOCALES: readonly DevNoticeLocale[] = [
  'en',
  'tl',
  'id',
  'sg',
  'km',
  'zh-TW',
] as const;

export const DEV_NOTICE_TRANSLATIONS: Record<DevNoticeLocale, DevNoticeCopy> = {
  en: {
    code: 'en',
    languageName: 'English',
    nativeName: 'Default',
    eyebrow: 'DEVELOPER NOTICE',
    heading: 'Before You Ride',
    paragraphOne:
      'This game is still in development, please refrain from any explicit comments of the game as I am a one game one dev work.',
    paragraphTwo:
      'The game has bugs and problems all throughout as this game was pushed because of the community.',
    vibeHeading: 'THIS GAME IS VIBECODED',
    vibeBody:
      'I am a transparent dev and yes the game is vibecoded. I assure you that the framesets and other parts are handmade by me.',
    tutorialEyebrow: 'TUTORIAL',
    tutorialHeading: 'How To Earn Money',
    tutorialTips: [
      'Earn money by racing down the alpine pass!',
      'Earn Money by Doing Drag Sprints against bots or other players!',
    ],
    tutorialWaitHint: 'Tutorial — continue unlocks in {s}s',
    continueReady: 'Continue',
    continueWaiting: 'Continue ({s}s)',
    waitHint: 'Please read this notice — continue unlocks in {s}s',
    readyHint: 'Thanks for reading. Enjoy the ride!',
    translateButtonAria: 'Change language',
    languageMenuHeading: 'Translation',
  },
  tl: {
    code: 'tl',
    languageName: 'Tagalog',
    nativeName: 'Filipino',
    eyebrow: 'PAALALA NG DEVELOPER',
    heading: 'Bago Ka Mag-Ride',
    paragraphOne:
      'Ang larong ito ay nasa development pa lamang. Pakiusap na iwasan ang anumang masamang o bastos na komento tungkol sa laro dahil ako ay isang tao lang na gumagawa nito (solo dev).',
    paragraphTwo:
      'Marami pang bugs at problema sa kabuuan ng laro dahil inilabas ito nang maaga para sa komunidad.',
    vibeHeading: 'ANG LARONG ITO AY VIBECODED',
    vibeBody:
      'Tapat ako bilang developer at oo, ang laro ay vibecoded. Sinisiguro ko sa inyo na ang mga frameset at iba pang piyesa ay gawang-kamay ko mismo.',
    tutorialEyebrow: 'TUTORIAL',
    tutorialHeading: 'Paano Kumita ng Pera',
    tutorialTips: [
      'Earn money by racing down the alpine pass!',
      'Earn Money by Doing Drag Sprints against bots or other players!',
    ],
    tutorialWaitHint: 'Tutorial — magbubukas ang button sa loob ng {s}s',
    continueReady: 'Magpatuloy',
    continueWaiting: 'Magpatuloy ({s}s)',
    waitHint: 'Pakibasa ang paalalang ito — magbubukas ang button sa loob ng {s}s',
    readyHint: 'Salamat sa pagbasa. Enjoy sa ride!',
    translateButtonAria: 'Palitan ang wika',
    languageMenuHeading: 'Pagsasalin',
  },
  id: {
    code: 'id',
    languageName: 'Indonesian',
    nativeName: 'Bahasa Indonesia',
    eyebrow: 'PEMBERITAHUAN PENGEMBANG',
    heading: 'Sebelum Kamu Mulai',
    paragraphOne:
      'Game ini masih dalam tahap pengembangan. Mohon hindari komentar kasar atau tidak pantas tentang game ini karena saya mengerjakannya seorang diri (solo dev).',
    paragraphTwo:
      'Game ini masih memiliki banyak bug dan masalah di berbagai bagian karena dirilis lebih cepat berkat dorongan komunitas.',
    vibeHeading: 'GAME INI VIBECODED',
    vibeBody:
      'Saya adalah developer yang transparan, dan ya, game ini dibuat dengan vibecoding. Saya pastikan bahwa frameset dan komponen lainnya adalah buatan tangan saya sendiri.',
    tutorialEyebrow: 'TUTORIAL',
    tutorialHeading: 'Cara Mendapatkan Uang',
    tutorialTips: [
      'Earn money by racing down the alpine pass!',
      'Earn Money by Doing Drag Sprints against bots or other players!',
    ],
    tutorialWaitHint: 'Tutorial — tombol aktif dalam {s}s',
    continueReady: 'Lanjutkan',
    continueWaiting: 'Lanjutkan ({s}s)',
    waitHint: 'Harap baca pemberitahuan ini — tombol aktif dalam {s}s',
    readyHint: 'Terima kasih sudah membaca. Selamat bermain!',
    translateButtonAria: 'Ganti bahasa',
    languageMenuHeading: 'Terjemahan',
  },
  sg: {
    code: 'sg',
    languageName: 'Singaporean',
    nativeName: 'Singlish / SG',
    eyebrow: 'DEV NOTICE LAH',
    heading: 'Before You Start Riding',
    paragraphOne:
      'This game still in development hor, please don’t leave explicit or harsh comments about the game — I am just one solo dev doing everything myself.',
    paragraphTwo:
      'Got quite a lot of bugs and issues all over the place because I pushed this game out early for the community.',
    vibeHeading: 'THIS GAME IS VIBECODED',
    vibeBody:
      'I transparent dev lah, yes this game is vibecoded. But confirm one — all the framesets and other bike parts are handmade by me myself.',
    tutorialEyebrow: 'TUTORIAL',
    tutorialHeading: 'How To Earn Money',
    tutorialTips: [
      'Earn money by racing down the alpine pass!',
      'Earn Money by Doing Drag Sprints against bots or other players!',
    ],
    tutorialWaitHint: 'Tutorial — can continue in {s}s',
    continueReady: 'Continue',
    continueWaiting: 'Continue ({s}s)',
    waitHint: 'Read finish first — can continue in {s}s',
    readyHint: 'Thanks for reading! Ride safe and enjoy.',
    translateButtonAria: 'Change language',
    languageMenuHeading: 'Translation',
  },
  km: {
    code: 'km',
    languageName: 'Cambodian',
    nativeName: 'ភាសាខ្មែរ',
    eyebrow: 'សេចក្ដីជូនដំណឹងពីអ្នកអភិវឌ្ឍន៍',
    heading: 'មុនពេលអ្នកចាប់ផ្ដើមជិះ',
    paragraphOne:
      'ហ្គេមនេះនៅតែកំពុងអភិវឌ្ឍនៅឡើយ សូមជៀសវាងការបញ្ចេញមតិអសុរោះ ឬមិនសមរម្យចំពោះហ្គេមនេះ ព្រោះខ្ញុំជាអ្នកអភិវឌ្ឍន៍តែម្នាក់គត់ដែលធ្វើហ្គេមនេះ។',
    paragraphTwo:
      'ហ្គេមនេះមានបញ្ហា និងកំហុសបច្ចេកទេស (bugs) នៅកន្លែងជាច្រើន ព្រោះហ្គេមនេះត្រូវបានបញ្ចេញមុនពេលកំណត់ដោយសារការជំរុញពីសហគមន៍។',
    vibeHeading: 'ហ្គេមនេះជា VIBECODED',
    vibeBody:
      'ខ្ញុំជាអ្នកអភិវឌ្ឍន៍ដែលមានតម្លាភាព ហើយបាទ/ចាស ហ្គេមនេះគឺ vibecoded។ ខ្ញុំសូមធានាថា framesets និងគ្រឿងបន្លាស់ផ្សេងៗទៀត គឺខ្ញុំធ្វើដោយដៃផ្ទាល់។',
    tutorialEyebrow: 'មេរៀនណែនាំ',
    tutorialHeading: 'របៀបរកប្រាក់',
    tutorialTips: [
      'Earn money by racing down the alpine pass!',
      'Earn Money by Doing Drag Sprints against bots or other players!',
    ],
    tutorialWaitHint: 'មេរៀនណែនាំ — ប៊ូតុងបន្តនឹងបើកក្នុងរយៈពេល {s} វិនាទី',
    continueReady: 'បន្ត',
    continueWaiting: 'បន្ត ({s}វិ)',
    waitHint: 'សូមអានសេចក្ដីជូនដំណឹងនេះ — ប៊ូតុងបន្តនឹងបើកក្នុងរយៈពេល {s} វិនាទី',
    readyHint: 'សូមអរគុណសម្រាប់ការអាន។ សូមរីករាយនឹងការលេង!',
    translateButtonAria: 'ប្ដូរភាសា',
    languageMenuHeading: 'ការបកប្រែ',
  },
  'zh-TW': {
    code: 'zh-TW',
    languageName: 'Taiwanese',
    nativeName: '繁體中文',
    eyebrow: '開發者公告',
    heading: '開始騎乘前',
    paragraphOne:
      '這款遊戲仍在開發中，請不要對遊戲留下任何不雅或惡意留言，因為這是我一個人獨立開發的作品。',
    paragraphTwo:
      '由於這款遊戲是在社群推動下提前釋出的，因此遊戲各處仍有許多錯誤（Bug）與問題。',
    vibeHeading: '這款遊戲是 VIBECODED',
    vibeBody:
      '我是一位坦誠的開發者，沒錯，這款遊戲的程式是 vibecoded。但我向大家保證，所有的車架（framesets）與其他零件都是我親手製作的。',
    tutorialEyebrow: '新手教學',
    tutorialHeading: '如何賺取金錢',
    tutorialTips: [
      'Earn money by racing down the alpine pass!',
      'Earn Money by Doing Drag Sprints against bots or other players!',
    ],
    tutorialWaitHint: '新手教學 — 將於 {s} 秒後解鎖繼續按鈕',
    continueReady: '繼續',
    continueWaiting: '繼續（{s}秒）',
    waitHint: '請先閱讀此公告 — 將於 {s} 秒後解鎖繼續按鈕',
    readyHint: '感謝你的閱讀，祝你騎得開心！',
    translateButtonAria: '切換語言',
    languageMenuHeading: '語言翻譯',
  },
};

export function getDevNoticeCopy(locale: DevNoticeLocale): DevNoticeCopy {
  return DEV_NOTICE_TRANSLATIONS[locale] ?? DEV_NOTICE_TRANSLATIONS[DEFAULT_DEV_NOTICE_LOCALE];
}

export function shouldShowDevNoticeTutorialStage(secondsLeft: number): boolean {
  return secondsLeft <= DEV_NOTICE_TUTORIAL_SWITCH_AT_SEC;
}

export function isDevNoticeContinueEnabled(secondsLeft: number): boolean {
  return secondsLeft <= 0;
}

export function formatDevNoticeContinueLabel(
  locale: DevNoticeLocale,
  secondsLeft: number
): string {
  const copy = getDevNoticeCopy(locale);
  const clamped = Math.max(0, Math.ceil(secondsLeft));
  if (clamped <= 0) return copy.continueReady;
  return copy.continueWaiting.replace('{s}', String(clamped));
}

export function formatDevNoticeHint(locale: DevNoticeLocale, secondsLeft: number): string {
  const copy = getDevNoticeCopy(locale);
  const clamped = Math.max(0, Math.ceil(secondsLeft));
  if (clamped <= 0) return copy.readyHint;
  const template = shouldShowDevNoticeTutorialStage(clamped)
    ? copy.tutorialWaitHint
    : copy.waitHint;
  return template.replace('{s}', String(clamped));
}

function getDefaultNoticeStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access failure
  }
  return null;
}

export function hasAcknowledgedDevNotice(
  storage: Pick<Storage, 'getItem'> | null | undefined = getDefaultNoticeStorage()
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(DEV_NOTICE_ACKNOWLEDGED_STORAGE_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function markDevNoticeAcknowledged(
  storage: Pick<Storage, 'setItem'> | null | undefined = getDefaultNoticeStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(DEV_NOTICE_ACKNOWLEDGED_STORAGE_KEY, '1');
    return true;
  } catch {
    return false;
  }
}
