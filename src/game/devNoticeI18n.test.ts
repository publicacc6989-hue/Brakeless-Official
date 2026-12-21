import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEV_NOTICE_LOCALE,
  DEV_NOTICE_COUNTDOWN_SEC,
  DEV_NOTICE_LOCALES,
  DEV_NOTICE_TRANSLATIONS,
  DEV_NOTICE_TUTORIAL_SWITCH_AT_SEC,
  formatDevNoticeContinueLabel,
  formatDevNoticeHint,
  getDevNoticeCopy,
  isDevNoticeContinueEnabled,
  shouldShowDevNoticeTutorialStage,
} from './devNoticeI18n';

test('default locale is English and all 6 requested locales are registered in order', () => {
  assert.equal(DEFAULT_DEV_NOTICE_LOCALE, 'en');
  assert.equal(DEV_NOTICE_COUNTDOWN_SEC, 30);
  assert.equal(DEV_NOTICE_TUTORIAL_SWITCH_AT_SEC, 10);
  assert.deepEqual([...DEV_NOTICE_LOCALES], ['en', 'tl', 'id', 'sg', 'km', 'zh-TW']);
});

test('every locale includes complete non-empty notice copy and vibecoded transparency statement', () => {
  for (const loc of DEV_NOTICE_LOCALES) {
    const copy = DEV_NOTICE_TRANSLATIONS[loc];
    assert.ok(copy, `missing translation for ${loc}`);
    assert.equal(copy.code, loc);
    assert.ok(copy.languageName.trim().length > 0);
    assert.ok(copy.nativeName.trim().length > 0);
    assert.ok(copy.eyebrow.trim().length > 0);
    assert.ok(copy.heading.trim().length > 0);
    assert.ok(copy.paragraphOne.trim().length > 0);
    assert.ok(copy.paragraphTwo.trim().length > 0);
    assert.ok(copy.vibeHeading.toUpperCase().includes('VIBECODED'));
    assert.ok(copy.vibeBody.trim().length > 0);
    assert.ok(copy.tutorialEyebrow.trim().length > 0);
    assert.ok(copy.tutorialHeading.trim().length > 0);
    assert.deepEqual([...copy.tutorialTips], [
      'Earn money by racing down the alpine pass!',
      'Earn Money by Doing Drag Sprints against bots or other players!',
    ]);
    assert.ok(copy.tutorialWaitHint.includes('{s}'));
    assert.ok(copy.continueReady.trim().length > 0);
    assert.ok(copy.continueWaiting.includes('{s}'));
    assert.ok(copy.waitHint.includes('{s}'));
    assert.ok(copy.readyHint.trim().length > 0);
  }
});

test('English copy includes the exact solo-dev and handmade parts notice details', () => {
  const en = getDevNoticeCopy('en');
  assert.match(en.paragraphOne, /still in development/i);
  assert.match(en.paragraphOne, /one game one dev/i);
  assert.match(en.paragraphTwo, /bugs and problems/i);
  assert.match(en.paragraphTwo, /community/i);
  assert.match(en.vibeHeading, /VIBECODED/);
  assert.match(en.vibeBody, /transparent dev/i);
  assert.match(en.vibeBody, /handmade by me/i);
});

test('countdown helpers disable continue until 0s and format labels for every locale', () => {
  assert.equal(isDevNoticeContinueEnabled(30), false);
  assert.equal(isDevNoticeContinueEnabled(1), false);
  assert.equal(isDevNoticeContinueEnabled(0), true);
  assert.equal(isDevNoticeContinueEnabled(-2), true);

  assert.equal(shouldShowDevNoticeTutorialStage(30), false);
  assert.equal(shouldShowDevNoticeTutorialStage(11), false);
  assert.equal(shouldShowDevNoticeTutorialStage(10), true);
  assert.equal(shouldShowDevNoticeTutorialStage(5), true);
  assert.equal(shouldShowDevNoticeTutorialStage(0), true);

  for (const loc of DEV_NOTICE_LOCALES) {
    const waiting = formatDevNoticeContinueLabel(loc, 30);
    assert.ok(waiting.includes('30'), `expected 30 in ${loc} waiting label: ${waiting}`);
    const ready = formatDevNoticeContinueLabel(loc, 0);
    assert.equal(ready, getDevNoticeCopy(loc).continueReady);

    const hintWait = formatDevNoticeHint(loc, 12);
    assert.ok(hintWait.includes('12'));
    const hintTutorial = formatDevNoticeHint(loc, 10);
    assert.ok(hintTutorial.includes('10'));
    assert.equal(hintTutorial, getDevNoticeCopy(loc).tutorialWaitHint.replace('{s}', '10'));
    assert.equal(formatDevNoticeHint(loc, 0), getDevNoticeCopy(loc).readyHint);
  }
});

test('developer notice acknowledgment persists one-time dismissal safely', async () => {
  const mod = await import('./devNoticeI18n');
  const backing = new Map<string, string>();
  const memoryStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
  };

  assert.equal(mod.hasAcknowledgedDevNotice(memoryStorage), false);
  assert.equal(mod.markDevNoticeAcknowledged(memoryStorage), true);
  assert.equal(mod.hasAcknowledgedDevNotice(memoryStorage), true);
  assert.equal(backing.get(mod.DEV_NOTICE_ACKNOWLEDGED_STORAGE_KEY), '1');

  const brokenStorage = {
    getItem: () => {
      throw new Error('storage blocked');
    },
    setItem: () => {
      throw new Error('storage blocked');
    },
  };
  assert.equal(mod.hasAcknowledgedDevNotice(brokenStorage), false);
  assert.equal(mod.markDevNoticeAcknowledged(brokenStorage), false);
  assert.equal(mod.hasAcknowledgedDevNotice(null), false);
});
