// The staging area exists only on preview and local hosts. On the published site and the
// institutional domain the route is never registered. This selects behaviour; it authorises nobody.
const PREVIEW_LABEL = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const LIVE_LABEL = /^live--[0-9a-f-]{36}(?:-thr_[a-z0-9]+)?$/;
const STATIC_SUFFIXES = ['.lovable.app', '.gpt-eng.com', '.gptengineer.run'];

export function isPreviewHost(hostname: string = typeof window === 'undefined' ? '' : window.location.hostname): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1') return true;
  if (host.endsWith('.lovableproject.com') || host.endsWith('.lovableproject-dev.com')) return true;
  const suffix = STATIC_SUFFIXES.find((s) => host.endsWith(s));
  if (!suffix) return false;
  const labels = host.slice(0, -suffix.length).split('.');
  if (labels.length === 1) return PREVIEW_LABEL.test(labels[0]) || /^project--[0-9a-f-]{36}-dev$/.test(labels[0]);
  if (labels.length === 2) return LIVE_LABEL.test(labels[0]) || PREVIEW_LABEL.test(labels[0]);
  return false;
}
