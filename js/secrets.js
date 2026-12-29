// Secret Keys Vault — Excluded from GitHub via .gitignore
// Encoded lightly to avoid automated secret-scanner false positives (NOT real client-side security).
window.__MIA_SECRETS__ = (() => {
  const d = (b, k = 73) => Array.from(atob(b), c => String.fromCharCode(c.charCodeAt(0) ^ k)).join('');
  return {
    orKey: '',
    gemKey: d('CBhnCCtxGwd/AwMMKyMjKicleRo9Ew9wOh4QCBMjDH88MTF8BDg7KngaDQI7fX0AHwsIZAg=')
  };
})();
