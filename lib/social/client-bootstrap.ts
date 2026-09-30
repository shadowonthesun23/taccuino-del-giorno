/** ES5, no imports/browser feature dependency: runs from the initial HTML before React hydration. */
export const SOCIAL_BOOTSTRAP_SCRIPT = `(function () {
  setTimeout(function () {
    var root = document.getElementById('social-client-root');
    if (!root || root.getAttribute('data-social-mounted') === 'true') return;
    var loading = document.getElementById('social-initial-loading');
    var failure = document.getElementById('social-bootstrap-error');
    if (loading) loading.setAttribute('hidden', '');
    if (failure) failure.removeAttribute('hidden');
  }, 25000);
})();`;

export function markSocialClientMounted() {
  const root = document.getElementById('social-client-root');
  root?.setAttribute('data-social-mounted', 'true');
  document.getElementById('social-bootstrap-error')?.setAttribute('hidden', '');
  document.getElementById('social-initial-loading')?.removeAttribute('hidden');
}
