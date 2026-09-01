const STORAGE_KEY = 'xr-admin-theme';

function systemPrefersDark() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function stored() {
  const value = localStorage.getItem(STORAGE_KEY);
  return value === 'dark' || value === 'light' ? value : null;
}

export function currentTheme() {
  return stored() || (systemPrefersDark() ? 'dark' : 'light');
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(STORAGE_KEY, theme);
}

export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  return next;
}

export function watchSystemTheme(onChange) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
    if (stored()) return;
    onChange(event.matches ? 'dark' : 'light');
  });
}
