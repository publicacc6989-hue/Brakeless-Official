export interface FullscreenOrientationResult {
  fullscreenActive: boolean;
  orientationLocked: boolean;
}

export interface PortraitOverlayCheck {
  isMobile: boolean;
  width: number;
  height: number;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface AutoFullscreenCheck {
  isMobile: boolean;
  width: number;
  height: number;
  mobileFullscreenEnabled: boolean;
  userQuitToPortrait: boolean;
  isFullscreen: boolean;
  isInIframe?: boolean;
}

export function isMobileOrTouchDevice(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  hasCoarsePointer = typeof window !== 'undefined'
    ? window.matchMedia?.('(pointer: coarse)').matches ?? false
    : false,
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0
): boolean {
  if (hasCoarsePointer || maxTouchPoints > 0) return true;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);
}

export function isLandscapeViewport(width: number, height: number): boolean {
  return width >= height;
}

export function shouldShowPortraitRotateOverlay({
  isMobile,
  width,
  height,
}: PortraitOverlayCheck): boolean {
  return isMobile && !isLandscapeViewport(width, height);
}

export function shouldAutoEnterFullscreen({
  isMobile,
  width,
  height,
  mobileFullscreenEnabled,
  userQuitToPortrait,
  isFullscreen,
  isInIframe = isEmbeddedIframe(),
}: AutoFullscreenCheck): boolean {
  if (isInIframe) return false;
  return (
    isMobile &&
    isLandscapeViewport(width, height) &&
    mobileFullscreenEnabled &&
    !userQuitToPortrait &&
    !isFullscreen
  );
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  };
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
  );
}

export function getActiveFullscreenElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  };
  const el =
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null;
  return el instanceof HTMLElement ? el : null;
}

export async function enterFullscreenLandscape(
  targetEl?: HTMLElement | null
): Promise<FullscreenOrientationResult> {
  let fullscreenActive = isFullscreenActive();
  let orientationLocked = false;

  if (typeof document !== 'undefined' && !fullscreenActive) {
    const el = (targetEl || document.documentElement) as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      mozRequestFullScreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        fullscreenActive = true;
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        fullscreenActive = true;
      } else if (el.mozRequestFullScreen) {
        await el.mozRequestFullScreen();
        fullscreenActive = true;
      } else if (el.msRequestFullscreen) {
        await el.msRequestFullscreen();
        fullscreenActive = true;
      }
    } catch {
      // Fullscreen may be blocked by browser/iframe policy; keep running smoothly
      fullscreenActive = isFullscreenActive();
    }
  }

  if (!isEmbeddedIframe() && typeof screen !== 'undefined' && screen.orientation) {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: 'landscape' | 'landscape-primary' | 'any') => Promise<void>;
    };
    if (typeof orientation.lock === 'function') {
      try {
        await orientation.lock('landscape');
        orientationLocked = true;
      } catch {
        // Orientation lock unsupported on some browsers (e.g. iOS Safari or desktop)
        orientationLocked = false;
      }
    }
  }

  return { fullscreenActive, orientationLocked };
}

export async function exitFullscreenLandscape(): Promise<void> {
  if (typeof screen !== 'undefined' && screen.orientation) {
    const orientation = screen.orientation as ScreenOrientation & {
      unlock?: () => void;
    };
    try {
      orientation.unlock?.();
    } catch {
      // ignore
    }
  }

  if (typeof document !== 'undefined' && isFullscreenActive()) {
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      mozCancelFullScreen?: () => Promise<void> | void;
      msExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (doc.exitFullscreen) {
        await doc.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      } else if (doc.mozCancelFullScreen) {
        await doc.mozCancelFullScreen();
      } else if (doc.msExitFullscreen) {
        await doc.msExitFullscreen();
      }
    } catch {
      // ignore
    }
  }
}

let desiredFullscreen = false;
let popupGuardUntilMs = 0;
let preferredTargetEl: HTMLElement | null = null;
let guardListenersAttached = false;
let restorePending = false;

export function setDesiredFullscreen(desired: boolean, targetEl?: HTMLElement | null): void {
  desiredFullscreen = desired;
  if (targetEl) {
    preferredTargetEl = targetEl;
  }
  if (!desired) {
    popupGuardUntilMs = 0;
    restorePending = false;
  }
}

export function getDesiredFullscreen(): boolean {
  return desiredFullscreen;
}

export function isFullscreenPopupGuardActive(nowMs = Date.now()): boolean {
  return popupGuardUntilMs > nowMs;
}

export function clearFullscreenPopupGuard(): void {
  popupGuardUntilMs = 0;
  restorePending = false;
}

async function attemptRestoreFullscreenIfNeeded(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!desiredFullscreen && !isFullscreenPopupGuardActive()) {
    restorePending = false;
    return;
  }
  if (isFullscreenActive()) {
    restorePending = false;
    return;
  }
  const target = preferredTargetEl || document.documentElement;
  const result = await enterFullscreenLandscape(target);
  if (result.fullscreenActive) {
    restorePending = false;
  } else {
    restorePending = true;
  }
}

function ensurePopupGuardListeners(): void {
  if (guardListenersAttached || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  guardListenersAttached = true;

  const onFsOrFocusRestore = () => {
    if (!desiredFullscreen && !isFullscreenPopupGuardActive()) return;
    if (!isFullscreenActive()) {
      restorePending = true;
      void attemptRestoreFullscreenIfNeeded();
    } else {
      restorePending = false;
    }
  };

  const onGestureRestore = () => {
    if (!restorePending && !isFullscreenPopupGuardActive()) return;
    if (!desiredFullscreen && !isFullscreenPopupGuardActive()) {
      restorePending = false;
      return;
    }
    if (!isFullscreenActive()) {
      void attemptRestoreFullscreenIfNeeded();
    } else {
      restorePending = false;
    }
  };

  document.addEventListener('fullscreenchange', onFsOrFocusRestore);
  document.addEventListener('webkitfullscreenchange', onFsOrFocusRestore);
  window.addEventListener('focus', onFsOrFocusRestore);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      onFsOrFocusRestore();
    }
  });
  window.addEventListener('pointerup', onGestureRestore, true);
  window.addEventListener('touchend', onGestureRestore, true);
  window.addEventListener('keydown', onGestureRestore, true);
}

/**
 * Arms a temporary fullscreen restoration guard before browser download/file-picker popups.
 * If Chrome/Android exits fullscreen when showing a Save/Download dialog, fullscreen is
 * immediately restored on dialog close, window focus, or the next pointer/touch event.
 */
export function beginFullscreenPopupGuard(
  targetEl?: HTMLElement | null,
  durationMs = 12000
): boolean {
  if (targetEl) {
    preferredTargetEl = targetEl;
  }
  const shouldProtect = isFullscreenActive() || desiredFullscreen;
  if (!shouldProtect) return false;
  desiredFullscreen = true;
  popupGuardUntilMs = Math.max(popupGuardUntilMs, Date.now() + durationMs);
  ensurePopupGuardListeners();
  return true;
}

export interface ProtectedDownloadOptions {
  filename: string;
  blob?: Blob;
  url?: string;
  targetEl?: HTMLElement | null;
}

/**
 * Triggers a client-side file download cleanly inside the active fullscreen root
 * without leaving fullscreen (and restores fullscreen if the OS/browser popup exits it).
 */
export function triggerProtectedDownload(options: ProtectedDownloadOptions): void {
  if (typeof document === 'undefined') return;
  const { filename, blob, url: providedUrl, targetEl } = options;
  const wasGuarded = beginFullscreenPopupGuard(targetEl);

  let objectUrl = providedUrl || '';
  let ownsUrl = false;
  if (!objectUrl && blob) {
    objectUrl = URL.createObjectURL(blob);
    ownsUrl = true;
  }
  if (!objectUrl) return;

  const host =
    getActiveFullscreenElement() ||
    (targetEl && document.contains(targetEl) ? targetEl : null) ||
    document.body ||
    document.documentElement;

  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  host.appendChild(anchor);
  anchor.click();
  anchor.remove();

  if (wasGuarded) {
    window.setTimeout(() => {
      if (isFullscreenPopupGuardActive() || desiredFullscreen) {
        void attemptRestoreFullscreenIfNeeded();
      }
    }, 60);
    window.setTimeout(() => {
      if (isFullscreenPopupGuardActive() || desiredFullscreen) {
        void attemptRestoreFullscreenIfNeeded();
      }
    }, 350);
  }

  if (ownsUrl) {
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }, 20000);
  }
}
