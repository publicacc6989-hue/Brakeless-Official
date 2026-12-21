import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildRepoCatalogFromFiles,
  isDefaultUnavailableCatalogId,
  isRepoPayloadUrl,
  mergeRepoMeshFiles,
  normalizeGitHubBlobToRawUrl,
  parseGitHubRepoInput,
  REPO_PART_FOLDERS,
  resolveRemoteModelUrl,
  scanRemoteGitHubModels,
  validateSafeRemoteAssetUrl,
  type RepoMeshFile,
} from './repoMeshManifest.ts';

function makeFile(folder: RepoMeshFile['folder'], relativePath: string, sizeBytes = 2048): RepoMeshFile {
  const filename = relativePath.split('/').pop() ?? relativePath;
  const lower = filename.toLowerCase();
  const format = lower.endsWith('.obj') ? 'obj' : lower.endsWith('.gltf') ? 'gltf' : 'glb';
  return {
    folder,
    relativePath,
    filename,
    url: folder === 'root' ? `/models/${filename}` : `/models/${folder}/${relativePath}`,
    format,
    sizeBytes,
  };
}

describe('repoMeshManifest', () => {
  it('defines all expected bike part folders', () => {
    const folders = REPO_PART_FOLDERS.map((f) => f.folder);
    for (const expected of [
      'framesets',
      'frames',
      'wheelsets',
      'stems',
      'handlebars',
      'forks',
      'cranksets',
      'pedals',
      'saddles',
      'seatposts',
      'brake-levers',
      'shifters',
      'accessories',
      'custom',
    ]) {
      assert.ok(folders.includes(expected as (typeof folders)[number]), `Missing folder ${expected}`);
    }
  });

  it('marks /models/ URLs as repo-managed and defaults new repo IDs to unavailable', () => {
    assert.equal(isRepoPayloadUrl('/models/stems/my-stem.glb'), true);
    assert.equal(isRepoPayloadUrl('/models/564 Frameset.glb'), true);
    assert.equal(isRepoPayloadUrl('/api/dev/assets/raw/abc.glb'), false);

    assert.equal(isDefaultUnavailableCatalogId('bike:dev:repo-frameset-fixie-my-frame'), true);
    assert.equal(isDefaultUnavailableCatalogId('bike:dev:repo-frameset-root-564-frameset'), true);
    assert.equal(isDefaultUnavailableCatalogId('bike:tsunami-snm100'), false);
  });

  it('auto-discovers root models, framesets, and standalone parts strictly as Unavailable', () => {
    const files: RepoMeshFile[] = [
      makeFile('root', '564 Frameset.glb'),
      makeFile('root', 'BXT V2.glb'),
      makeFile('root', 'Look R96.glb'),
      makeFile('stems', 'thomson-x2.glb'),
    ];

    const catalog = buildRepoCatalogFromFiles(files);
    assert.equal(catalog.bikes.length, 3);
    assert.ok(catalog.bikes.every((b) => b.available === false));
    assert.ok(catalog.bikes.every((b) => isRepoPayloadUrl(b.importedParts[0]?.payloadUrl)));

    assert.equal(catalog.parts.length, 1);
    assert.equal(catalog.parts[0].available, false);
  });

  it('parses GitHub repo identifiers, normalizes blob URLs to raw, and blocks private/unsafe URLs', () => {
    assert.deepEqual(parseGitHubRepoInput('https://github.com/kaito/brakeless-assets.git'), {
      owner: 'kaito',
      repo: 'brakeless-assets',
    });
    assert.deepEqual(parseGitHubRepoInput('kaito/brakeless-assets'), {
      owner: 'kaito',
      repo: 'brakeless-assets',
    });
    assert.equal(parseGitHubRepoInput('../bad/repo'), null);

    assert.equal(
      normalizeGitHubBlobToRawUrl('https://github.com/kaito/assets/blob/main/framesets/track.glb'),
      'https://raw.githubusercontent.com/kaito/assets/main/framesets/track.glb'
    );

    assert.equal(validateSafeRemoteAssetUrl('http://127.0.0.1:8080/a.glb'), null);
    assert.equal(validateSafeRemoteAssetUrl('https://localhost/a.glb'), null);
    assert.equal(validateSafeRemoteAssetUrl('https://169.254.169.254/latest/meta-data'), null);
    assert.equal(validateSafeRemoteAssetUrl('javascript:alert(1)'), null);
    assert.ok(
      validateSafeRemoteAssetUrl('https://github.com/kaito/assets/blob/main/frames/pro.glb')?.startsWith(
        'https://raw.githubusercontent.com/kaito/assets/main/frames/pro.glb'
      )
    );
  });

  it('resolves remote GitHub/CDN model URLs and merges local + remote files without duplicates', () => {
    const ghUrl = resolveRemoteModelUrl('framesets/my frame.glb', {
      githubRepo: 'kaito/brakeless-assets',
      branch: 'main',
      pathPrefix: 'models',
    });
    assert.equal(
      ghUrl,
      'https://raw.githubusercontent.com/kaito/brakeless-assets/main/models/framesets/my%20frame.glb'
    );

    const cdnUrl = resolveRemoteModelUrl('stems/stem.glb', {
      assetBaseUrl: 'https://assets.brakeless.example/models/',
    });
    assert.equal(cdnUrl, 'https://assets.brakeless.example/models/stems/stem.glb');

    const local = [makeFile('root', 'tsunami-snm100.glb'), makeFile('root', '564 Frameset.glb')];
    const remote = [
      { ...makeFile('root', 'tsunami-snm100.glb'), source: 'github' as const },
      {
        folder: 'root' as const,
        relativePath: '564 Frameset.glb',
        filename: '564 Frameset.glb',
        url: '/models/564%20Frameset.glb',
        format: 'glb' as const,
        sizeBytes: 4096,
        source: 'github' as const,
        remoteUrl: 'https://raw.githubusercontent.com/kaito/brakeless-assets/main/public/models/564%20Frameset.glb',
      },
      { ...makeFile('custom', 'carbon-aero.glb'), source: 'github' as const },
    ];
    const merged = mergeRepoMeshFiles(local, remote);
    assert.equal(merged.length, 3);
    assert.equal(merged.find((f) => f.filename === 'tsunami-snm100.glb')?.source, 'local');
    const spaced = merged.find((f) => f.filename === '564 Frameset.glb');
    assert.ok(spaced);
    assert.equal(
      spaced.remoteUrl,
      'https://raw.githubusercontent.com/kaito/brakeless-assets/main/public/models/564%20Frameset.glb'
    );
    assert.equal(merged.find((f) => f.filename === 'carbon-aero.glb')?.source, 'github');
  });

  it('scans GitHub tree paths under public/models/ cleanly and preserves full raw URLs', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          tree: [
            { path: 'public/models/564 Frameset.glb', type: 'blob', size: 12000 },
            { path: 'public/models/stems/thomson x2.glb', type: 'blob', size: 8000 },
            { path: 'public/models/cars/traffic-cars.glb', type: 'blob', size: 50000 },
            { path: 'README.md', type: 'blob', size: 500 },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    try {
      const result = await scanRemoteGitHubModels(
        {
          githubRepo: 'kaito/brakeless-assets',
          branch: 'main',
          pathPrefix: '',
        },
        { forceRefresh: true }
      );
      assert.equal(result.warning, undefined);
      assert.equal(result.files.length, 2);
      assert.equal(result.files[0].folder, 'root');
      assert.equal(result.files[0].filename, '564 Frameset.glb');
      assert.equal(
        result.files[0].remoteUrl,
        'https://raw.githubusercontent.com/kaito/brakeless-assets/main/public/models/564%20Frameset.glb'
      );
      assert.equal(result.files[1].folder, 'stems');
      assert.equal(result.files[1].relativePath, 'thomson x2.glb');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

