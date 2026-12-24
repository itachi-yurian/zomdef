/**
 * Real PWA installation support — no simulated prompts.
 *
 *  - Chromium (Android Chrome, Edge, Samsung Internet, desktop Chrome/Edge) fires `beforeinstallprompt`;
 *    we keep the event and only call prompt() when the player presses "Install".
 *  - iOS/iPadOS has no install API: players use Share → Add to Home Screen, so we show instructions.
 *  - Installed state is detected from several signals (display-mode media queries, navigator.standalone,
 *    the `appinstalled` event), because no single one works everywhere.
 */
const state = { deferred: null, installedNow: false, outcome: null };
const listeners = new Set();
const emit = () => listeners.forEach((fn) => { try { fn(getInstallState()); } catch (e) { console.warn(e); } });

let started = false;
export function initInstall() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep the mini-infobar away; we offer the install from Settings instead
    state.deferred = e;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    state.installedNow = true;
    state.deferred = null;
    emit();
  });
  for (const q of ['(display-mode: standalone)', '(display-mode: fullscreen)', '(display-mode: minimal-ui)']) {
    window.matchMedia?.(q).addEventListener?.('change', emit);
  }
}

export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function isStandalone() {
  const mm = (q) => window.matchMedia?.(q).matches ?? false;
  return mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)') || mm('(display-mode: minimal-ui)') || window.navigator.standalone === true;
}

/** Apps that open links in a small browser of their own. */
const EMBEDDED = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|TikTok|musical_ly|Bytedance|Twitter for|LinkedInApp|Pinterest\//;

/** Best-effort platform + browser sniffing, used ONLY to choose which instructions to show. */
export function detectPlatform(ua = navigator.userAgent, nav = navigator) {
  const iPadOS = nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1; // iPadOS 13+ reports as a Mac
  const ios = /iPhone|iPad|iPod/.test(ua) || iPadOS;
  const android = /Android/i.test(ua);
  let browser = 'other';
  if (ios) {
    if (/GSA\//.test(ua) || EMBEDDED.test(ua)) browser = 'inapp';
    else if (/CriOS/.test(ua)) browser = 'chrome';
    else if (/FxiOS/.test(ua)) browser = 'firefox';
    else if (/EdgiOS/.test(ua)) browser = 'edge';
    else if (/Safari/.test(ua)) browser = 'safari';
  } else {
    if (/SamsungBrowser/.test(ua)) browser = 'samsung';
    else if (/Edg\//.test(ua)) browser = 'edge';
    else if (/OPR\/|Opera/.test(ua)) browser = 'opera';
    else if (/Firefox\//.test(ua)) browser = 'firefox';
    else if (/Chrome\//.test(ua)) browser = 'chrome';
    else if (/Safari\//.test(ua)) browser = 'safari';
    if (/; wv\)/.test(ua) || EMBEDDED.test(ua)) browser = 'inapp';
  }
  const iosVersion = ios ? Number((ua.match(/OS (\d+)_/) || [])[1] || (iPadOS ? 17 : 0)) : 0;
  return { os: ios ? 'ios' : android ? 'android' : 'desktop', browser, iosVersion };
}

/**
 * What the Settings card should show:
 *   installed  – running as the installed app (or it was just installed)
 *   prompt     – a native install prompt is available (show a real Install button)
 *   ios        – iPhone/iPad: Add to Home Screen instructions
 *   manual     – no prompt exposed, but the browser can install from its menu (instructions)
 *   unsupported– this browser cannot install web apps
 */
export function getInstallState() {
  const p = detectPlatform();
  if (isStandalone()) return { kind: 'installed', standalone: true, ...p };
  if (state.installedNow) return { kind: 'installed', standalone: false, ...p };
  if (state.deferred) return { kind: 'prompt', ...p, dismissed: state.outcome === 'dismissed' };
  if (p.os === 'ios') return { kind: 'ios', ...p };
  if (p.browser === 'inapp') return { kind: 'unsupported', reason: 'inapp', ...p };
  if (p.os === 'desktop' && p.browser === 'firefox') return { kind: 'unsupported', reason: 'firefox-desktop', ...p };
  if (p.os === 'desktop' && p.browser === 'other') return { kind: 'unsupported', reason: 'unknown', ...p };
  return { kind: 'manual', ...p, dismissed: state.outcome === 'dismissed' };
}

/** Shows the browser's own install dialog. Resolves to 'accepted' | 'dismissed' | 'unavailable'. */
export async function promptInstall() {
  const e = state.deferred;
  if (!e) return 'unavailable';
  state.deferred = null; // a prompt event can only be used once
  try {
    await e.prompt();
    const choice = await e.userChoice;
    state.outcome = choice?.outcome ?? 'dismissed';
  } catch {
    state.outcome = 'dismissed';
  }
  if (state.outcome === 'accepted') state.installedNow = true;
  emit();
  return state.outcome;
}

/** Browser-specific steps for installing from the browser menu (no native prompt available). */
export function manualSteps({ os, browser }) {
  if (os === 'android') {
    if (browser === 'samsung') return [['menu', 'Tap the menu (☰) at the bottom'], ['plusbox', 'Choose “Add page to” → “Home screen”'], ['check', 'Confirm with “Add”']];
    if (browser === 'firefox') return [['menu', 'Tap the ⋮ menu'], ['download', 'Choose “Install”'], ['check', 'Confirm with “Add”']];
    return [['menu', 'Tap the ⋮ menu in the top-right corner'], ['download', 'Choose “Install app” or “Add to Home screen”'], ['check', 'Confirm with “Install”']];
  }
  if (browser === 'safari') return [['share', 'In the menu bar choose File (or the Share button)'], ['plusbox', 'Choose “Add to Dock”'], ['check', 'Confirm with “Add”']];
  return [['download', 'Click the install icon at the right of the address bar'], ['menu', 'or open the browser menu → “Install Zombie Defense”'], ['check', 'Confirm with “Install”']];
}

export function iosSteps({ browser, iosVersion }) {
  const shareWhere = browser === 'safari' ? 'Tap the Share button (square with an arrow) in the toolbar' : 'Tap the Share button (in the address bar or menu)';
  const steps = [];
  if (browser !== 'safari' && !(iosVersion >= 16)) steps.push(['globe', 'Open Zombie Defense in Safari']);
  steps.push(['share', shareWhere], ['plusbox', 'Scroll and choose “Add to Home Screen”'], ['check', 'Tap “Add” in the top-right corner']);
  return steps;
}
