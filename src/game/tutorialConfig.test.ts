import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createDefaultDevTutorialConfig,
  normalizeDevTutorialConfig,
} from './devStudioMath.ts';
import { DevStudioStore } from './devStudioStore.ts';

test('normalizeDevTutorialConfig returns defaults for invalid input and trims/clamps valid edits', () => {
  const defaults = createDefaultDevTutorialConfig('2026-12-19T00:00:00.000Z');
  assert.ok(defaults.sections.length >= 3);
  assert.deepEqual(normalizeDevTutorialConfig(null).sections, defaults.sections);

  const normalized = normalizeDevTutorialConfig({
    title: '  Earn Cash Fast  ',
    subtitle: '  Best routes for new riders  ',
    footerTip: '  Save up for carbon wheels!  ',
    sections: [
      {
        id: 'sec-1',
        title: '  City Sprints  ',
        rewardLabel: '  ₱900  ',
        summary: '  Short loops  ',
        tips: ['  Tip A  ', '', '   ', 'Tip B'],
      },
      {
        id: 'empty',
        title: '',
        rewardLabel: '',
        summary: '',
        tips: [],
      },
    ],
    updatedAt: '2026-12-19T12:00:00.000Z',
  });

  assert.equal(normalized.title, 'Earn Cash Fast');
  assert.equal(normalized.subtitle, 'Best routes for new riders');
  assert.equal(normalized.footerTip, 'Save up for carbon wheels!');
  assert.equal(normalized.sections.length, 1);
  assert.equal(normalized.sections[0].title, 'City Sprints');
  assert.equal(normalized.sections[0].rewardLabel, '₱900');
  assert.deepEqual(normalized.sections[0].tips, ['Tip A', 'Tip B']);
});

test('DevStudioStore.saveTutorial persists and exposes tutorial in publicState', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brakeless-tut-'));
  try {
    const store = new DevStudioStore(path.join(tmpDir, 'dev-studio.json'));
    const res = await store.saveTutorial({
      title: 'Money Guide',
      subtitle: 'Custom subtitle',
      footerTip: 'Custom tip',
      sections: [
        {
          id: 'custom-1',
          title: 'Hill Climb',
          rewardLabel: '₱2,000',
          summary: 'Climb fast for bonus payouts.',
          tips: ['Shift down early'],
        },
      ],
    });

    assert.equal(res.tutorial.title, 'Money Guide');
    assert.equal(res.publicState.tutorial?.title, 'Money Guide');
    assert.equal(store.getPublicState(false).tutorial?.sections.length, 1);
    assert.equal(store.getPublicState(false).tutorial?.sections[0].rewardLabel, '₱2,000');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
