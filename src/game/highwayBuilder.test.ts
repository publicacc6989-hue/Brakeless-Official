import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHighwayObjects,
  DEFAULT_HIGHWAY_BUILDER_CONFIG,
  estimateHighwayStats,
  HIGHWAY_OBJECT_PREFIX,
} from './highwayBuilder';

test('Long Stretch highway emits valid unique objects with grade, gantries, lights, and viaduct piers', () => {
  const cfg = {
    ...DEFAULT_HIGHWAY_BUILDER_CONFIG,
    mode: 'stretch' as const,
    headingDeg: 45,
    stretch: {
      ...DEFAULT_HIGHWAY_BUILDER_CONFIG.stretch,
      lanes: 6 as const,
      segments: 4,
      segmentLengthM: 40,
      gradePct: 4,
      elevationM: 5,
      overpassPillars: true,
      gantries: true,
      streetlights: true,
      roadSigns: true,
    },
  };
  const res = buildHighwayObjects(cfg, [10, 2, -5], 'b1');
  assert.equal(res.totalLengthM, 160);
  assert.equal(res.intersectionCount, 0);
  assert.ok(res.objects.length > 40);

  const ids = new Set<string>();
  for (const obj of res.objects) {
    assert.ok(obj.id.startsWith(HIGHWAY_OBJECT_PREFIX));
    assert.equal(ids.has(obj.id), false, `Duplicate id ${obj.id}`);
    ids.add(obj.id);
    assert.ok(obj.position.every(Number.isFinite));
    assert.ok(obj.rotationDeg.every(Number.isFinite));
    assert.ok(obj.scale.every((v) => Number.isFinite(v) && v > 0));
  }

  assert.ok(res.objects.some((o) => o.name.includes('Viaduct Pier')));
  assert.ok(res.objects.some((o) => o.name.includes('Gantry Truss')));
  assert.ok(res.objects.some((o) => o.name.includes('Lamp')));
  assert.ok(res.objects.some((o) => o.name.includes('Asphalt') && o.meshProps?.collidable === true));
  const est = estimateHighwayStats(cfg);
  assert.equal(est.partCount, res.objects.length);
});

test('City Highway Network builds intersections, crosswalks, traffic signals, sidewalks, and buildings', () => {
  const cfg = {
    ...DEFAULT_HIGHWAY_BUILDER_CONFIG,
    mode: 'city' as const,
    city: {
      ...DEFAULT_HIGHWAY_BUILDER_CONFIG.city,
      layout: 'grid' as const,
      cols: 2,
      rows: 2,
      lanes: 4 as const,
      crosswalks: true,
      trafficLights: true,
      streetlights: true,
      buildingPads: true,
    },
  };
  const res = buildHighwayObjects(cfg, [0, 0, 0], 'c1');
  assert.equal(res.intersectionCount, 4);
  assert.ok(res.objects.some((o) => o.name.includes('Intersection')));
  assert.ok(res.objects.some((o) => o.name.includes('Crosswalk')));
  assert.ok(res.objects.some((o) => o.name.includes('Signal')));
  assert.ok(res.objects.some((o) => o.name.includes('Sidewalk')));
  assert.ok(res.objects.some((o) => o.name.includes('Building')));
  const est = estimateHighwayStats(cfg);
  assert.equal(est.intersectionCount, 4);
  assert.equal(est.partCount, res.objects.length);
});

test('City Highway boulevard and cross layouts generate expected intersection counts', () => {
  const cross = buildHighwayObjects(
    {
      ...DEFAULT_HIGHWAY_BUILDER_CONFIG,
      mode: 'city',
      city: { ...DEFAULT_HIGHWAY_BUILDER_CONFIG.city, layout: 'cross', cols: 3, rows: 3 },
    },
    [0, 0, 0],
    'cx'
  );
  assert.equal(cross.intersectionCount, 1);

  const blvd = buildHighwayObjects(
    {
      ...DEFAULT_HIGHWAY_BUILDER_CONFIG,
      mode: 'city',
      city: { ...DEFAULT_HIGHWAY_BUILDER_CONFIG.city, layout: 'boulevard', cols: 3, rows: 3 },
    },
    [0, 0, 0],
    'bv'
  );
  assert.equal(blvd.intersectionCount, 3);
});
