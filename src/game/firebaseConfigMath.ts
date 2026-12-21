export interface FirebaseConfigLike {
  projectId?: unknown;
  appId?: unknown;
  apiKey?: unknown;
  authDomain?: unknown;
  firestoreDatabaseId?: unknown;
}

const PLACEHOLDER_MARKERS = [
  'remixed-project-id',
  'default_ghp_project',
  'placeholder',
  'your-',
  'your_',
  'changeme',
  'replace-me',
  'replace_me',
  'my_firebase',
  'dummy',
  'todo',
];

function isValidConfigString(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_MARKERS.some((marker) => lower.includes(marker));
}

export function isValidFirebaseConfig(config: unknown): config is Required<
  Pick<FirebaseConfigLike, 'projectId' | 'appId' | 'apiKey'>
> &
  FirebaseConfigLike {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false;
  const cfg = config as FirebaseConfigLike;
  if (!isValidConfigString(cfg.projectId)) return false;
  if (!isValidConfigString(cfg.apiKey)) return false;
  if (!isValidConfigString(cfg.appId)) return false;
  if (cfg.firestoreDatabaseId !== undefined && typeof cfg.firestoreDatabaseId === 'string') {
    const dbTrimmed = cfg.firestoreDatabaseId.trim().toLowerCase();
    if (PLACEHOLDER_MARKERS.some((marker) => dbTrimmed.includes(marker))) {
      return false;
    }
  }
  return true;
}

export function resolveCloudAdminEmail(
  envAdminEmail: string | undefined,
  _projectId?: string | undefined
): string {
  return typeof envAdminEmail === 'string' ? envAdminEmail.trim() : '';
}
