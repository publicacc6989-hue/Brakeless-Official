import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FeedbackStore } from './feedbackStore.ts';
import {
  filterFeedbackReports,
  mergeFeedbackReports,
  summarizeFeedbackReports,
  validateAndNormalizeFeedbackInput,
} from './feedbackTypes.ts';

test('validateAndNormalizeFeedbackInput rejects short/invalid reports and trims control characters', () => {
  assert.equal(validateAndNormalizeFeedbackInput({ type: 'invalid', title: 'Hi!', description: 'Enough detail' }).ok, false);
  assert.equal(validateAndNormalizeFeedbackInput({ type: 'bug', title: 'no', description: 'Enough detail' }).ok, false);
  assert.equal(validateAndNormalizeFeedbackInput({ type: 'bug', title: 'Valid title', description: 'tiny' }).ok, false);

  const ok = validateAndNormalizeFeedbackInput({
    type: 'suggestion',
    title: '  Night Rain Mode \u0007 ',
    description: '  Add wet road reflections and rain audio on Alpine Pass.  ',
    reporterName: '',
    mapId: 'mountain',
    appVersion: '1.0.0',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.input.title, 'Night Rain Mode');
    assert.equal(ok.input.reporterName, 'Guest');
    assert.equal(ok.input.mapId, 'mountain');
  }
});

test('FeedbackStore supports atomic create, list, update status/note, and delete', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brakeless-feedback-'));
  const filePath = path.join(tmpDir, 'feedback.json');
  try {
    const store = new FeedbackStore(filePath);
    assert.deepEqual(store.listReports(), []);

    const createdBug = await store.createReport({
      type: 'bug',
      title: 'Rear tire clips curb',
      description: 'Happens when skidding hard on the left guardrail.',
      reporterName: '@rider1',
      mapId: 'mountain',
      appVersion: '1.0.0',
    });
    assert.equal(createdBug.ok, true);
    if (!createdBug.ok) return;

    const createdIdea = await store.createReport({
      type: 'suggestion',
      title: 'Add speedometer units toggle',
      description: 'Would love quick switching between KM/H and MPH.',
      reporterName: '@rider2',
      appVersion: '1.0.0',
    });
    assert.equal(createdIdea.ok, true);
    if (!createdIdea.ok) return;

    const list = store.listReports();
    assert.equal(list.length, 2);

    const updated = await store.updateReport(createdBug.report.id, {
      status: 'in_progress',
      devNote: 'Checking collision margin on Alpine Pass.',
    });
    assert.ok(updated);
    assert.equal(updated.status, 'in_progress');
    assert.equal(updated.devNote, 'Checking collision margin on Alpine Pass.');

    assert.equal(await store.deleteReport(createdIdea.report.id), true);
    assert.equal(await store.deleteReport(createdIdea.report.id), false);
    assert.equal(store.listReports().length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mergeFeedbackReports deduplicates server + cloud items, prefers latest update, and summarizes/filters accurately', () => {
  const server = [
    {
      id: 'fb_1',
      type: 'bug' as const,
      status: 'open' as const,
      title: 'Skid audio loop stuck',
      description: 'Sound continues after wipeout.',
      reporterName: '@alpha',
      mapId: 'city',
      appVersion: '1.0.0',
      deviceInfo: 'Windows',
      devNote: '',
      source: 'server' as const,
      createdAt: '2026-12-20T01:00:00.000Z',
      updatedAt: '2026-12-20T01:00:00.000Z',
    },
  ];
  const cloud = [
    {
      ...server[0],
      status: 'resolved' as const,
      devNote: 'Fixed audio cleanup.',
      source: 'cloud' as const,
      updatedAt: '2026-12-20T02:00:00.000Z',
    },
    {
      id: 'fb_2',
      type: 'suggestion' as const,
      status: 'open' as const,
      title: 'More handlebar tape colors',
      description: 'Add neon green and white grip tape.',
      reporterName: '@beta',
      mapId: '',
      appVersion: '1.0.0',
      deviceInfo: 'Android',
      devNote: '',
      source: 'cloud' as const,
      createdAt: '2026-12-20T03:00:00.000Z',
      updatedAt: '2026-12-20T03:00:00.000Z',
    },
  ];

  const merged = mergeFeedbackReports(server, cloud);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'fb_2');
  assert.equal(merged[0].source, 'cloud');
  assert.equal(merged[1].id, 'fb_1');
  assert.equal(merged[1].source, 'both');
  assert.equal(merged[1].status, 'resolved');

  const stats = summarizeFeedbackReports(merged);
  assert.deepEqual(stats, {
    total: 2,
    open: 1,
    inProgress: 0,
    resolved: 1,
    dismissed: 0,
    bugs: 1,
    suggestions: 1,
  });

  assert.equal(filterFeedbackReports(merged, { typeFilter: 'bug' }).length, 1);
  assert.equal(filterFeedbackReports(merged, { statusFilter: 'open' }).length, 1);
  assert.equal(filterFeedbackReports(merged, { search: 'neon green' }).length, 1);
  assert.equal(filterFeedbackReports(merged, { search: 'nonexistent' }).length, 0);
});
