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

export function applyBranding(app) {
  if (!app) return;
  const root = document.documentElement;
  if (app.colors) {
    if (app.colors.primary) root.style.setProperty('--primary', app.colors.primary);
    if (app.colors.accent) root.style.setProperty('--accent', app.colors.accent);
  }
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
