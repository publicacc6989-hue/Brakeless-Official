export function isIPadOS(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  platform = typeof navigator !== 'undefined' ? navigator.platform : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0
): boolean {
  if (/iPad/i.test(userAgent)) return true;
  // iPadOS 13+ reports a desktop Macintosh user agent with multi-touch support.
  if (platform === 'MacIntel' && maxTouchPoints > 1) return true;
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return true;
  return false;
}

export function isIOSDevice(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  platform = typeof navigator !== 'undefined' ? navigator.platform : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0
): boolean {
  if (/iPhone|iPod/i.test(userAgent)) return true;
  return isIPadOS(userAgent, platform, maxTouchPoints);
}

export function isIOSSafari(
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  platform = typeof navigator !== 'undefined' ? navigator.platform : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0
): boolean {
  if (!isIOSDevice(userAgent, platform, maxTouchPoints)) return false;
  // Third-party iOS browsers include their own token while still using WebKit.
  return !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(userAgent);
}

export function isIOSStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

let touchGuardsInstalled = false;

/**
 * Applies iOS Safari/Home Screen runtime guards:
 * - Tracks visualViewport height into --app-vh for accurate fullscreen layout
 *   when Safari toolbars expand/collapse.
 * - Blocks accidental pinch-zoom gesture events on the game shell while keeping
 *   inputs editable.
 * - Blocks rapid double-tap zoom on buttons/canvas controls.
 */
export function applyIOSTouchGuards(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const updateViewportHeight = () => {
    const h = window.visualViewport?.height ?? window.innerHeight;
    if (h > 0) {
      document.documentElement.style.setProperty('--app-vh', `${Math.round(h)}px`);
    }
  };
  updateViewportHeight();

  const onViewportResize = () => updateViewportHeight();
  window.addEventListener('resize', onViewportResize, { passive: true });
  window.addEventListener('orientationchange', onViewportResize, { passive: true });
  window.visualViewport?.addEventListener('resize', onViewportResize, { passive: true });

  const ios = isIOSDevice();
  if (ios) {
    document.documentElement.classList.add('is-ios');
    if (isIOSStandalone()) {
      document.documentElement.classList.add('is-ios-standalone');
    }
  }

  if (!ios || touchGuardsInstalled) {
    return () => {
      window.removeEventListener('resize', onViewportResize);
      window.removeEventListener('orientationchange', onViewportResize);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
    };
  }
  touchGuardsInstalled = true;

  const preventGesture = (e: Event) => {
    if (!isEditableElement(e.target)) {
      e.preventDefault();
    }
  };

  let lastTouchEndMs = 0;
  const preventDoubleTapZoom = (e: TouchEvent) => {
    if (isEditableElement(e.target)) return;
    if (e.touches.length > 1) return;
    const now = Date.now();
    if (now - lastTouchEndMs <= 280) {
      e.preventDefault();
    }
    lastTouchEndMs = now;
  };

  document.addEventListener('gesturestart', preventGesture, { passive: false });
  document.addEventListener('gesturechange', preventGesture, { passive: false });
  document.addEventListener('touchend', preventDoubleTapZoom, { passive: false });

  return () => {
    touchGuardsInstalled = false;
    window.removeEventListener('resize', onViewportResize);
    window.removeEventListener('orientationchange', onViewportResize);
    window.visualViewport?.removeEventListener('resize', onViewportResize);
    document.removeEventListener('gesturestart', preventGesture);
    document.removeEventListener('gesturechange', preventGesture);
    document.removeEventListener('touchend', preventDoubleTapZoom);
  };
}
