// Theme follows the device setting by default; ?theme=light or ?theme=dark forces one.
export function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }
}
