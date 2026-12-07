import { api } from './api.js';
import { setLang } from './i18n.js';

export const state = {
  boot: null,
  user: null,
  lang: 'ur',
  theme: 'dark',
  voice: '',
  rate: 1,
  installPrompt: null
};

export function go(path) {
  const target = path.startsWith('#') ? path : `#/${path.replace(/^\//, '')}`;
  if (location.hash === target) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = target;
  }
}

export const localized = (obj) => {
  if (!obj) return '';
  if (typeof obj === 'string') return obj;
  return obj[state.lang] || obj.en || '';
};

export function applyTheme(theme) {
  state.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = state.theme;
  try {
    localStorage.setItem('bc_theme', state.theme);
  } catch {
    /* ignore */
  }
}

// Mix a #rrggbb colour towards black (amount < 0) or white (amount > 0).
function shade(hex, amount) {
  const m = /^#([0-9a-fA-F]{6})$/.exec(String(hex || ''));
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const target = amount < 0 ? 0 : 255;
  const p = Math.min(Math.abs(amount), 1);
  const mix = (v) => Math.round(v + (target - v) * p);
  return `#${[mix((n >> 16) & 255), mix((n >> 8) & 255), mix(n & 255)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

// Brand colours saved in admin override theme.css. An empty value falls back to the theme.
export function applyBrandColors(colors) {
  if (!colors) return;
  const root = document.documentElement;
  const set = (name, value) => {
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  };
  set('--primary', colors.primary);
  set('--accent', colors.accent);
  set('--text', colors.text);
  if (colors.bg) {
    root.style.setProperty('--bg-0', colors.bg);
    root.style.setProperty('--bg-1', shade(colors.bg, 0.06));
    root.style.setProperty('--bg-2', shade(colors.bg, 0.12));
  } else {
    for (const name of ['--bg-0', '--bg-1', '--bg-2']) root.style.removeProperty(name);
  }
}

export function applyBranding(app) {
  if (!app) return;
  applyBrandColors(app.colors);
}

export function applyLang(lang) {
  state.lang = lang === 'sk' ? 'sk' : 'ur';
  setLang(state.lang);
  try {
    localStorage.setItem('bc_lang', state.lang);
  } catch {
    /* ignore */
  }
}

export async function refreshBoot() {
  const boot = await api('/api/bootstrap');
  state.boot = boot;
  state.user = boot.user;
  if (boot.user) {
    state.lang = boot.user.lang;
    state.theme = boot.user.theme;
    state.voice = boot.user.voice || '';
    state.rate = boot.user.rate || 1;
    setLang(state.lang);
    applyTheme(state.theme);
  } else {
    let storedLang = 'ur';
    let storedTheme = 'dark';
    try {
      storedLang = localStorage.getItem('bc_lang') || 'ur';
      storedTheme = localStorage.getItem('bc_theme') || 'dark';
    } catch {
      /* ignore */
    }
    setLang(storedLang);
    applyTheme(storedTheme);
    state.lang = storedLang === 'sk' ? 'sk' : 'ur';
  }
  applyBranding(boot.app);
  return boot;
}

export async function refreshUser() {
  const data = await api('/api/me');
  state.user = data.user;
  return data;
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 12) return { en: 'Good morning', ur: 'صبح بخیر', sk: 'سویر بخیر' };
  if (h < 17) return { en: 'Good afternoon', ur: 'السلام علیکم', sk: 'السلام علیکم' };
  return { en: 'Good evening', ur: 'شام بخیر', sk: 'شام بخیر' };
}
