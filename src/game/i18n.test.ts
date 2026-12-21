import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGE_OPTIONS, getTranslations, normalizeGameLanguage } from './i18n';

test('normalizeGameLanguage supports all configured languages and defaults safely to en', () => {
  for (const option of LANGUAGE_OPTIONS) {
    assert.equal(normalizeGameLanguage(option.code), option.code);
    assert.equal(normalizeGameLanguage(option.code.toUpperCase()), option.code);
  }
  assert.equal(normalizeGameLanguage('unknown'), 'en');
  assert.equal(normalizeGameLanguage(undefined), 'en');
  assert.equal(normalizeGameLanguage(null), 'en');
});

test('getTranslations provides complete non-empty strings for every language', () => {
  const enKeys = Object.keys(getTranslations('en')) as Array<keyof ReturnType<typeof getTranslations>>;
  for (const option of LANGUAGE_OPTIONS) {
    const strings = getTranslations(option.code);
    for (const key of enKeys) {
      assert.equal(typeof strings[key], 'string', `Missing string ${key} for ${option.code}`);
      assert.ok(strings[key].trim().length > 0, `Empty string ${key} for ${option.code}`);
    }
  }
  assert.equal(getTranslations('ja').tabLanguage, '言語');
  assert.equal(getTranslations('tl').tabLanguage, 'Wika');
  assert.equal(getTranslations('es').tabLanguage, 'Idioma');
});
