// The client: toasts.
import { $, ui } from './state';

// ---------------------------------------------------------------- toasts
export function toast(msg: string, ms = 2500) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(ui.toastTimer);
  if (ms) ui.toastTimer = window.setTimeout(() => { t.hidden = true; }, ms);
}
export function hideToast() { $('toast').hidden = true; }
