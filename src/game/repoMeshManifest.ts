import fs from 'node:fs';
import path from 'node:path';
import type {
  DevCustomBikeSpec,
  DevCustomWheelsetSpec,
  DevCustomPartSpec,
  DevImportedPartSpec,
  DevAudienceAvailability,
  DevExternalAssetConfig,
} from './devStudioTypes.ts';
import type { BikeCategory } from './types.ts';
import {
  createNewDevBikeSpec,
  createNewDevWheelsetSpec,
  createNewDevCustomPartSpec,
} from './devStudioMath.ts';

export type RepoPartFolder =
  | 'framesets'
  | 'frames'
  | 'wheelsets'
  | 'stems'
  | 'handlebars'
  | 'forks'
  | 'cranksets'
  | 'pedals'
  | 'saddles'
  | 'seatposts'
  | 'brake-levers'
  | 'shifters'
  | 'accessories'
  | 'custom';

export interface RepoFolderSpec {
  folder: RepoPartFolder;
  label: string;
  defaultSlot: string;
}

export const REPO_PART_FOLDERS: readonly RepoFolderSpec[] = [
  { folder: 'framesets', label: 'Framesets', defaultSlot: 'frame' },
  { folder: 'frames', label: 'Frames', defaultSlot: 'frame' },
  { folder: 'wheelsets', label: 'Wheelsets', defaultSlot: 'wheelset' },
  { folder: 'stems', label: 'Stems', defaultSlot: 'stem' },
  { folder: 'handlebars', label: 'Handlebars', defaultSlot: 'handlebar' },
  { folder: 'forks', label: 'Forks', defaultSlot: 'fixieFork' },
  { folder: 'cranksets', label: 'Cranksets', defaultSlot: 'crankset' },
  { folder: 'pedals', label: 'Pedals', defaultSlot: 'pedalStyle' },
  { folder: 'saddles', label: 'Saddles', defaultSlot: 'saddle' },
  { folder: 'seatposts', label: 'Seatposts', defaultSlot: 'seatpost' },
  { folder: 'brake-levers', label: 'Brake Levers', defaultSlot: 'leftBrakeLever' },
  { folder: 'shifters', label: 'Shifters', defaultSlot: 'shifter' },
  { folder: 'accessories', label: 'Accessories', defaultSlot: 'accessory' },
  { folder: 'custom', label: 'Custom Meshes', defaultSlot: 'frame' },
];

export const REPO_FOLDER_MAP = new Map<string, RepoFolderSpec>(
  REPO_PART_FOLDERS.map((f) => [f.folder, f])
);

export const CORE_STOCK_MODEL_REL_PATHS = new Set<string>([
  'tsunami-snm100.glb',
  'nandor-frame.glb',
  'stem-1.obj',
  'dropbar-1.obj',
  'dropbar-2-velobike-skat.glb',
  'bullhorn-1.glb',
  'ttbar-1.glb',
  'enchanted-gravel-27-fork.glb',
  'hassns-rigid-fork.glb',
  'kocevlo-gravel-fork.glb',
  'cyclist.glb',
  'cyclist-1.glb',
  'cyclist-2.glb',
  'cyclist-3.glb',
  'cars/traffic-cars.glb',
  'foliage/low-poly-forest-pack.glb',
  'foliage/realistic-fir-lods.glb',
  'foliage/stylized-nature-pack.glb',
]);

export const CORE_STOCK_MODEL_DIRS = new Set<string>([
  'cars',
  'city-map',
  'foliage',
  'lcg3-parts',
]);

export interface RepoMeshFile {
  folder: RepoPartFolder | 'root';
  relativePath: string;
  filename: string;
  url: string;
  format: 'glb' | 'gltf' | 'obj';
  sizeBytes: number;
  source?: 'local' | 'github' | 'cdn';
  remoteUrl?: string;
}

export interface RepoMeshManifest {
  generatedAt: string;
  folders: string[];
  files: RepoMeshFile[];
}

export interface DiscoveredRepoCatalog {
  bikes: DevCustomBikeSpec[];
  wheelsets: DevCustomWheelsetSpec[];
  parts: DevCustomPartSpec[];
}

export interface LocalCustomModelFileInfo {
  relativePath: string;
  filename: string;
  sizeBytes: number;
  url: string;
}

export interface ModelsStorageStats {
  modelsDirBytes: number;
  modelsFileCount: number;
  coreModelsBytes: number;
  customModelsBytes: number;
  devAssetsBytes: number;
  devAssetsFileCount: number;
  customLocalFiles: LocalCustomModelFileInfo[];
}

export function isRepoPayloadUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.startsWith('/models/') || url.includes('/models/');
}

export function isDefaultUnavailableCatalogId(catalogId: string): boolean {
  return (
    catalogId.startsWith('bike:dev:repo-') ||
    (catalogId.startsWith('part:') && catalogId.includes(':repo-')) ||
    catalogId.startsWith('bike:dev:root-') ||
    catalogId.startsWith('part:custom:repo-')
  );
}

export function slugifyRepoSegment(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'item'
  );
}

export function parseGitHubRepoInput(raw: string): { owner: string; repo: string } | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  let candidate = trimmed
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = candidate.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const [owner, repo] = parts;
  if (
    owner === '.' ||
    owner === '..' ||
    repo === '.' ||
    repo === '..' ||
    owner.includes('..') ||
    repo.includes('..') ||
    !/^[a-zA-Z0-9._-]+$/.test(owner) ||
    !/^[a-zA-Z0-9._-]+$/.test(repo)
  ) {
    return null;
  }
  return { owner, repo };
}

export function normalizeExternalAssetConfig(
  raw: unknown
): DevExternalAssetConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const parsedRepo =
    typeof obj.githubRepo === 'string' ? parseGitHubRepoInput(obj.githubRepo) : null;
  const githubRepo = parsedRepo ? `${parsedRepo.owner}/${parsedRepo.repo}` : '';
  const rawBranch = typeof obj.branch === 'string' ? obj.branch.trim() : '';
  const branch =
    rawBranch && /^[a-zA-Z0-9._/-]{1,80}$/.test(rawBranch) && !rawBranch.includes('..')
      ? rawBranch
      : 'main';
  const rawPrefix = typeof obj.pathPrefix === 'string' ? obj.pathPrefix.trim() : '';
  const pathPrefix = rawPrefix
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.\./g, '')
    .slice(0, 120);

  let assetBaseUrl = '';
  if (typeof obj.assetBaseUrl === 'string' && obj.assetBaseUrl.trim()) {
    const validated = validateSafeRemoteAssetUrl(obj.assetBaseUrl.trim());
    if (validated) {
      assetBaseUrl = validated.replace(/\/+$/, '');
    }
  }

  return {
    githubRepo,
    branch,
    pathPrefix,
    assetBaseUrl,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function normalizeGitHubBlobToRawUrl(rawUrl: string): string {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'github.com' || host === 'www.github.com') {
      const segs = parsed.pathname.split('/').filter(Boolean);
      // /owner/repo/blob/branch/path/to/file.glb OR /owner/repo/raw/branch/path/to/file.glb
      if (segs.length >= 5 && (segs[2] === 'blob' || segs[2] === 'raw')) {
        const [owner, repo, , branch, ...rest] = segs;
        return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`;
      }
    }
  } catch {
    // ignore non-URL strings
  }
  return trimmed;
}

function isBlockedPrivateHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
    return true;
  }
  return false;
}

export function validateSafeRemoteAssetUrl(
  rawUrl: string,
  allowedOrigins?: string[]
): string | null {
  const normalized = normalizeGitHubBlobToRawUrl(rawUrl);
  if (!normalized) return null;
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (isBlockedPrivateHostname(parsed.hostname)) {
    return null;
  }
  if (parsed.protocol === 'http:') {
    const originAllowed = (allowedOrigins ?? []).includes(parsed.origin);
    if (!originAllowed) return null;
  }
  if (allowedOrigins && allowedOrigins.length > 0 && !allowedOrigins.includes(parsed.origin)) {
    return null;
  }
  return parsed.toString();
}

export function resolveRemoteModelUrl(
  relPath: string,
  config: DevExternalAssetConfig
): string | null {
  const cleanRel = String(relPath ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!cleanRel || cleanRel.includes('..') || cleanRel.includes('\0')) {
    return null;
  }
  const encodedRel = cleanRel
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  if (config.assetBaseUrl) {
    const base = config.assetBaseUrl.replace(/\/+$/, '');
    const candidate = `${base}/${encodedRel}`;
    return validateSafeRemoteAssetUrl(candidate);
  }

  const parsedRepo = config.githubRepo ? parseGitHubRepoInput(config.githubRepo) : null;
  if (!parsedRepo) return null;
  const branch = encodeURIComponent(config.branch || 'main');
  const prefix = config.pathPrefix
    ? `${config.pathPrefix
        .split('/')
        .filter(Boolean)
        .map((s) => encodeURIComponent(s))
        .join('/')}/`
    : '';
  const candidate = `https://raw.githubusercontent.com/${encodeURIComponent(parsedRepo.owner)}/${encodeURIComponent(parsedRepo.repo)}/${branch}/${prefix}${encodedRel}`;
  return validateSafeRemoteAssetUrl(candidate);
}

interface RemoteTreeCacheEntry {
  key: string;
  fetchedAtMs: number;
  files: RepoMeshFile[];
  warning?: string;
}

let remoteTreeCache: RemoteTreeCacheEntry | null = null;
const REMOTE_TREE_CACHE_TTL_MS = 60_000;

export async function scanRemoteGitHubModels(
  config: DevExternalAssetConfig,
  options: { forceRefresh?: boolean; githubToken?: string } = {}
): Promise<{ files: RepoMeshFile[]; warning?: string }> {
  const parsedRepo = config.githubRepo ? parseGitHubRepoInput(config.githubRepo) : null;
  if (!parsedRepo) {
    return { files: [] };
  }
  const branch = config.branch || 'main';
  const prefix = (config.pathPrefix || '').replace(/^\/+|\/+$/g, '');
  const cacheKey = `${parsedRepo.owner}/${parsedRepo.repo}@${branch}:${prefix}:${config.assetBaseUrl || ''}`;

  if (
    !options.forceRefresh &&
    remoteTreeCache &&
    remoteTreeCache.key === cacheKey &&
    Date.now() - remoteTreeCache.fetchedAtMs < REMOTE_TREE_CACHE_TTL_MS
  ) {
    return { files: remoteTreeCache.files, warning: remoteTreeCache.warning };
  }

  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(parsedRepo.owner)}/${encodeURIComponent(parsedRepo.repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'BRAKELESS-Asset-Sync/1.0',
  };
  if (options.githubToken) {
    headers.Authorization = `Bearer ${options.githubToken}`;
  }

  try {
    const resp = await fetch(apiUrl, {
      headers,
      signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) {
      const warning = `GitHub repo scan returned HTTP ${resp.status}. Verify repo "${parsedRepo.owner}/${parsedRepo.repo}" and branch "${branch}".`;
      remoteTreeCache = { key: cacheKey, fetchedAtMs: Date.now(), files: [], warning };
      return { files: [], warning };
    }
    const data = (await resp.json()) as {
      tree?: Array<{ path?: string; type?: string; size?: number }>;
    };
    const tree = Array.isArray(data.tree) ? data.tree : [];
    const files: RepoMeshFile[] = [];

    for (const item of tree) {
      if (item.type !== 'blob' || typeof item.path !== 'string') continue;
      const rawRepoPath = item.path.replace(/^\/+/, '');
      let rel = rawRepoPath;
      if (prefix) {
        if (!rel.startsWith(`${prefix}/`)) continue;
        rel = rel.slice(prefix.length + 1);
      } else if (rel.startsWith('public/models/')) {
        rel = rel.slice('public/models/'.length);
      }
      if (!rel || rel.includes('..')) continue;
      const lower = rel.toLowerCase();
      if (!lower.endsWith('.glb') && !lower.endsWith('.gltf') && !lower.endsWith('.obj')) {
        continue;
      }
      const format: 'glb' | 'gltf' | 'obj' = lower.endsWith('.obj')
        ? 'obj'
        : lower.endsWith('.gltf')
        ? 'gltf'
        : 'glb';

      const segs = rel.split('/').filter(Boolean);
      const firstSeg = segs.length > 1 ? segs[0] : '';
      if (CORE_STOCK_MODEL_DIRS.has(firstSeg)) continue;
      const folderSpec = firstSeg ? REPO_FOLDER_MAP.get(firstSeg) : undefined;
      const folder: RepoPartFolder | 'root' = folderSpec ? folderSpec.folder : 'root';
      const relativePath = folderSpec ? segs.slice(1).join('/') : rel;
      const filename = segs[segs.length - 1] || rel;
      const urlPath = rel
        .split('/')
        .map((s) => encodeURIComponent(s))
        .join('/');

      let remoteUrl = resolveRemoteModelUrl(rel, config) ?? undefined;
      if (!config.assetBaseUrl && !prefix && rawRepoPath !== rel) {
        const encodedFull = rawRepoPath
          .split('/')
          .map((s) => encodeURIComponent(s))
          .join('/');
        remoteUrl =
          validateSafeRemoteAssetUrl(
            `https://raw.githubusercontent.com/${encodeURIComponent(parsedRepo.owner)}/${encodeURIComponent(parsedRepo.repo)}/${encodeURIComponent(branch)}/${encodedFull}`
          ) ?? remoteUrl;
      }

      files.push({
        folder,
        relativePath,
        filename,
        url: `/models/${urlPath}`,
        format,
        sizeBytes: typeof item.size === 'number' && item.size > 0 ? item.size : 2048,
        source: 'github',
        remoteUrl,
      });
    }

    remoteTreeCache = { key: cacheKey, fetchedAtMs: Date.now(), files };
    return { files };
  } catch (err) {
    const warning =
      err instanceof Error ? `GitHub scan error: ${err.message}` : 'GitHub scan failed.';
    return { files: [], warning };
  }
}

function normalizeModelUrlKey(rawUrl: string): string {
  try {
    return decodeURIComponent(rawUrl);
  } catch {
    return rawUrl;
  }
}

export function mergeRepoMeshFiles(
  localFiles: readonly RepoMeshFile[],
  remoteFiles: readonly RepoMeshFile[]
): RepoMeshFile[] {
  const byUrl = new Map<string, RepoMeshFile>();
  for (const rf of remoteFiles) {
    byUrl.set(normalizeModelUrlKey(rf.url), { ...rf, source: rf.source ?? 'github' });
  }
  for (const lf of localFiles) {
    const key = normalizeModelUrlKey(lf.url);
    const existingRemote = byUrl.get(key);
    byUrl.set(key, {
      ...lf,
      source: lf.source ?? 'local',
      ...(existingRemote?.remoteUrl ? { remoteUrl: existingRemote.remoteUrl } : {}),
    });
  }
  return Array.from(byUrl.values());
}

export function scanModelsStorageStats(
  modelsRootDir = path.resolve(process.cwd(), 'public', 'models'),
  devAssetsDir = path.resolve(process.cwd(), 'data', 'dev-assets')
): ModelsStorageStats {
  let modelsDirBytes = 0;
  let modelsFileCount = 0;
  let coreModelsBytes = 0;
  let customModelsBytes = 0;
  const customLocalFiles: LocalCustomModelFileInfo[] = [];

  const walkModels = (currentDir: string, relPrefix = '') => {
    if (!fs.existsSync(currentDir)) return;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walkModels(fullPath, rel);
      } else if (entry.isFile()) {
        let size = 0;
        try {
          size = fs.statSync(fullPath).size;
        } catch {
          size = 0;
        }
        modelsDirBytes += size;
        modelsFileCount += 1;
        const firstSeg = rel.split('/')[0] || '';
        const isCore =
          CORE_STOCK_MODEL_REL_PATHS.has(rel) ||
          CORE_STOCK_MODEL_DIRS.has(firstSeg) ||
          rel === 'custom/README.md';
        if (isCore) {
          coreModelsBytes += size;
        } else {
          customModelsBytes += size;
          const lower = entry.name.toLowerCase();
          if (lower.endsWith('.glb') || lower.endsWith('.gltf') || lower.endsWith('.obj')) {
            customLocalFiles.push({
              relativePath: rel,
              filename: entry.name,
              sizeBytes: size,
              url: `/models/${rel.split('/').map((s) => encodeURIComponent(s)).join('/')}`,
            });
          }
        }
      }
    }
  };

  walkModels(modelsRootDir);

  let devAssetsBytes = 0;
  let devAssetsFileCount = 0;
  if (fs.existsSync(devAssetsDir)) {
    try {
      for (const entry of fs.readdirSync(devAssetsDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        try {
          devAssetsBytes += fs.statSync(path.join(devAssetsDir, entry.name)).size;
          devAssetsFileCount += 1;
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }

  customLocalFiles.sort((a, b) => b.sizeBytes - a.sizeBytes);

  return {
    modelsDirBytes,
    modelsFileCount,
    coreModelsBytes,
    customModelsBytes,
    devAssetsBytes,
    devAssetsFileCount,
    customLocalFiles,
  };
}

function detectRepoChassisHint(name: string, fallback: BikeCategory = 'fixie'): BikeCategory {
  const lower = name.toLowerCase();
  if (
    lower.includes('mtb') ||
    lower.includes('mountain') ||
    lower.includes('gravel') ||
    lower.includes('bxt') ||
    lower.includes('enduro')
  ) {
    return 'mtb';
  }
  return fallback;
}

function inferFramesetSlotFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.includes('fork')) return 'fixieFork';
  if (lower.includes('rear') || lower.includes('wheel')) return 'wheelset';
  return 'frame';
}

function buildRepoImportedPart(
  partId: string,
  slot: string,
  file: RepoMeshFile
): DevImportedPartSpec {
  return {
    id: partId.slice(0, 110),
    slot: slot as DevImportedPartSpec['slot'],
    name: file.filename.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '),
    format: file.format,
    payloadData: '',
    payloadUrl: file.url,
    replaceStockSlot: true,
    transform: {
      pos: [0, 0, 0],
      rot: [0, 0, 0],
      scale: [1, 1, 1],
    },
  };
}

export function scanModelsDirectory(
  modelsRootDir = path.resolve(process.cwd(), 'public', 'models')
): RepoMeshManifest {
  const files: RepoMeshFile[] = [];
  const foldersList = REPO_PART_FOLDERS.map((f) => f.folder);

  if (!fs.existsSync(modelsRootDir)) {
    return {
      generatedAt: new Date().toISOString(),
      folders: foldersList,
      files: [],
    };
  }

  // 1. Scan root /public/models/ for direct .glb, .gltf, .obj files
  try {
    const rootEntries = fs.readdirSync(modelsRootDir, { withFileTypes: true });
    for (const entry of rootEntries) {
      if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (lower.endsWith('.glb') || lower.endsWith('.gltf') || lower.endsWith('.obj')) {
          const fullPath = path.join(modelsRootDir, entry.name);
          let sizeBytes = 2048;
          try {
            sizeBytes = fs.statSync(fullPath).size;
          } catch {
            // ignore
          }
          const format = lower.endsWith('.obj') ? 'obj' : lower.endsWith('.gltf') ? 'gltf' : 'glb';
          files.push({
            folder: 'root',
            relativePath: entry.name,
            filename: entry.name,
            url: `/models/${entry.name}`,
            format,
            sizeBytes,
            source: 'local',
          });
        }
      }
    }
  } catch {
    // ignore
  }

  // 2. Scan each subfolder in REPO_PART_FOLDERS
  for (const spec of REPO_PART_FOLDERS) {
    const subDir = path.join(modelsRootDir, spec.folder);
    if (!fs.existsSync(subDir)) continue;

    const walk = (currentDir: string, relativePrefix = '') => {
      try {
        const entries = fs.readdirSync(currentDir, { withFileTypes: true });
        for (const entry of entries) {
          const relPath = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            walk(path.join(currentDir, entry.name), relPath);
          } else if (entry.isFile()) {
            const lower = entry.name.toLowerCase();
            if (lower.endsWith('.glb') || lower.endsWith('.gltf') || lower.endsWith('.obj')) {
              const fullPath = path.join(currentDir, entry.name);
              let sizeBytes = 2048;
              try {
                sizeBytes = fs.statSync(fullPath).size;
              } catch {
                // ignore
              }
              const format = lower.endsWith('.obj') ? 'obj' : lower.endsWith('.gltf') ? 'gltf' : 'glb';
              files.push({
                folder: spec.folder,
                relativePath: relPath,
                filename: entry.name,
                url: `/models/${spec.folder}/${relPath}`,
                format,
                sizeBytes,
                source: 'local',
              });
            }
          }
        }
      } catch {
        // ignore
      }
    };

    walk(subDir);
  }

  return {
    generatedAt: new Date().toISOString(),
    folders: foldersList,
    files,
  };
}

export function buildRepoCatalogFromFiles(
  files: readonly RepoMeshFile[],
  nowIso = new Date().toISOString()
): DiscoveredRepoCatalog {
  const bikes: DevCustomBikeSpec[] = [];
  const wheelsets: DevCustomWheelsetSpec[] = [];
  const parts: DevCustomPartSpec[] = [];

  const byFolder = new Map<string, RepoMeshFile[]>();
  for (const f of files) {
    const list = byFolder.get(f.folder) ?? [];
    list.push(f);
    byFolder.set(f.folder, list);
  }

  // 1. Framesets + Root files + Custom folder -> Bikes
  const framesetFiles = [
    ...(byFolder.get('framesets') ?? []),
    ...(byFolder.get('custom') ?? []),
    ...(byFolder.get('root') ?? []),
  ].sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  const framesetGroups = new Map<string, { label: string; files: RepoMeshFile[] }>();
  for (const file of framesetFiles) {
    const segs = file.relativePath.split('/').filter(Boolean);
    const groupKey = segs.length > 1 ? `dir:${segs[0]}` : `file:${segs[0]}`;
    const label = segs.length > 1 ? segs[0] : file.filename;
    const grp = framesetGroups.get(groupKey) ?? { label, files: [] };
    grp.files.push(file);
    framesetGroups.set(groupKey, grp);
  }

  for (const [groupKey, grp] of framesetGroups.entries()) {
    const slug = slugifyRepoSegment(groupKey.replace(/^(dir|file):/, ''));
    const bikeId = `repo-frameset-${slug}`;
    const chassisHint = detectRepoChassisHint(grp.label, 'fixie');
    const chassis: BikeCategory = chassisHint === 'mtb' ? 'mtb' : 'fixie';
    const importedParts: DevImportedPartSpec[] = grp.files.map((f, idx) => {
      const slot = grp.files.length === 1 ? 'frame' : inferFramesetSlotFromFilename(f.filename);
      const partSlug = slugifyRepoSegment(f.relativePath.replace(/\//g, '-'));
      return buildRepoImportedPart(
        `repo-fs-part-${slug}-${idx}-${partSlug}`.slice(0, 110),
        slot,
        f
      );
    });

    const bikeDraft = createNewDevBikeSpec({
      id: bikeId,
      name: grp.label.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '),
      chassis,
      baseFramesetId: chassis === 'mtb' ? 'mtb-base' : 'tsunami-snm100',
    });
    bikes.push({
      ...bikeDraft,
      available: false, // Strict guarantee: Default Unavailable
      price: 0,
      importedParts,
      updatedAt: nowIso,
    });
  }

  // 2. Wheelsets folder
  const wheelsetFiles = byFolder.get('wheelsets') ?? [];
  const wsGroups = new Map<string, RepoMeshFile[]>();
  for (const f of wheelsetFiles) {
    const segs = f.relativePath.split('/').filter(Boolean);
    const gKey = segs.length > 1 ? segs[0] : f.filename.replace(/\.[^/.]+$/, '');
    const list = wsGroups.get(gKey) ?? [];
    list.push(f);
    wsGroups.set(gKey, list);
  }

  for (const [gKey, filesInGroup] of wsGroups.entries()) {
    const slug = slugifyRepoSegment(gKey);
    const chassis = detectRepoChassisHint(gKey, 'fixie');
    const frontFile =
      filesInGroup.find((f) => f.filename.toLowerCase().includes('front')) ?? filesInGroup[0];
    const rearFile =
      filesInGroup.find((f) => f.filename.toLowerCase().includes('rear')) ??
      filesInGroup[1] ??
      frontFile;

    const frontPart = buildRepoImportedPart(`repo-ws-f-${slug}`, 'wheelset', frontFile);
    const rearPart = buildRepoImportedPart(`repo-ws-r-${slug}`, 'wheelset', rearFile);

    const wsDraft = createNewDevWheelsetSpec({
      id: `repo-ws-${slug}`,
      name: gKey.replace(/[-_]/g, ' '),
      chassis,
    });
    wheelsets.push({
      ...wsDraft,
      available: false, // Strict guarantee: Default Unavailable
      price: 0,
      frontWheelPart: frontPart,
      rearWheelPart: rearPart,
      updatedAt: nowIso,
    });
  }

  // 3. Standalone parts folders
  const partFolders: { folder: RepoPartFolder; slot: string }[] = [
    { folder: 'frames', slot: 'frame' },
    { folder: 'stems', slot: 'stem' },
    { folder: 'handlebars', slot: 'handlebar' },
    { folder: 'forks', slot: 'fixieFork' },
    { folder: 'cranksets', slot: 'crankset' },
    { folder: 'pedals', slot: 'pedalStyle' },
    { folder: 'saddles', slot: 'saddle' },
    { folder: 'seatposts', slot: 'seatpost' },
    { folder: 'brake-levers', slot: 'leftBrakeLever' },
    { folder: 'shifters', slot: 'shifter' },
    { folder: 'accessories', slot: 'accessory' },
  ];

  for (const pf of partFolders) {
    const pFiles = byFolder.get(pf.folder) ?? [];
    for (const file of pFiles) {
      const slug = slugifyRepoSegment(file.relativePath.replace(/\//g, '-'));
      const partId = `repo-${pf.folder}-${slug}`;
      const importedPart = buildRepoImportedPart(partId, pf.slot, file);
      const partDraft = createNewDevCustomPartSpec({
        id: partId,
        name: file.filename.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '),
        slot: pf.slot as DevImportedPartSpec['slot'],
        chassis: detectRepoChassisHint(file.filename, 'fixie'),
        part: importedPart,
        available: false,
        price: 0,
      });
      parts.push({
        ...partDraft,
        updatedAt: nowIso,
      });
    }
  }

  return { bikes, wheelsets, parts };
}

export function mergeRepoCatalogIntoStudio(params: {
  discovered: DiscoveredRepoCatalog;
  customBikes: DevCustomBikeSpec[];
  customWheelsets: DevCustomWheelsetSpec[];
  customParts: DevCustomPartSpec[];
  availability: Record<string, DevAudienceAvailability>;
  getWheelsetCatalogId: (ws: DevCustomWheelsetSpec) => string;
  getPartCatalogId: (cp: DevCustomPartSpec) => string;
}): {
  customBikes: DevCustomBikeSpec[];
  customWheelsets: DevCustomWheelsetSpec[];
  customParts: DevCustomPartSpec[];
  availability: Record<string, DevAudienceAvailability>;
  addedCount: number;
} {
  const { discovered, getWheelsetCatalogId, getPartCatalogId } = params;
  const customBikes = [...params.customBikes];
  const customWheelsets = [...params.customWheelsets];
  const customParts = [...params.customParts];
  const availability = { ...params.availability };
  let addedCount = 0;

  const existingBikeIds = new Set(customBikes.map((b) => b.id));
  for (const bike of discovered.bikes) {
    const bikeKey = `bike:dev:${bike.id}`;
    if (!existingBikeIds.has(bike.id)) {
      customBikes.push(bike);
      addedCount++;
    }
    if (!availability[bikeKey]) {
      availability[bikeKey] = { dev: false, players: false };
    }
  }

  const existingWsIds = new Set(customWheelsets.map((w) => w.id));
  for (const ws of discovered.wheelsets) {
    const wsKey = getWheelsetCatalogId(ws);
    if (!existingWsIds.has(ws.id)) {
      customWheelsets.push(ws);
      addedCount++;
    }
    if (!availability[wsKey]) {
      availability[wsKey] = { dev: false, players: false };
    }
  }

  const existingPartIds = new Set(customParts.map((p) => p.id));
  for (const cp of discovered.parts) {
    const partKey = getPartCatalogId(cp);
    if (!existingPartIds.has(cp.id)) {
      customParts.push(cp);
      addedCount++;
    }
    if (!availability[partKey]) {
      availability[partKey] = { dev: false, players: false };
    }
  }

  return {
    customBikes,
    customWheelsets,
    customParts,
    availability,
    addedCount,
  };
}
