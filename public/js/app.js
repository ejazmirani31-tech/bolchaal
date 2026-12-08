import { api, errorText, errorHtml } from './api.js';
import { icon, esc, avatar, toast, loadingBlock, progressRing, fmtDate, openModal, enhancePasswordFields } from './ui.js';
import { t, LANGS, pick } from './i18n.js';
import * as voice from './voice.js';
import { state, go, localized, applyTheme, applyLang, refreshBoot, refreshUser, applyBranding, applyUserAppearance, greeting } from './store.js';
import { renderCourse, renderLesson } from './views/course.js';
import { renderTranslate } from './views/translate.js';
import { renderPractice } from './views/practice.js';
import { renderGrammar, renderGrammarTopic } from './views/grammar.js';
import { renderScript, renderScriptCourse } from './views/script.js';
import { renderTest } from './views/test.js';
import { renderProfile } from './views/profile.js';
import { renderAdmin } from './views/admin.js';

const appEl = document.getElementById('app');

const NAV = [
  { key: 'dashboard', label: 'Dashboard', icon: 'home' },
  { key: 'translate', label: 'Speak & Translate', icon: 'mic' },
  { key: 'course', label: '90-Day Course', icon: 'book' },
  { key: 'practice', label: 'Practice', icon: 'headphones' },
  { key: 'grammar', label: 'Grammar', icon: 'layers' },
  { key: 'script', label: 'Script to Course', icon: 'file' },
  { key: 'test', label: 'Tests', icon: 'target' }
];

const ADMIN_NAV = [
  { key: 'admin', label: 'Overview', icon: 'chart' },
  { key: 'admin/users', label: 'Users & Access', icon: 'users' },
  { key: 'admin/lessons', label: 'Course Lessons', icon: 'book' },
  { key: 'admin/grammar', label: 'Grammar Content', icon: 'layers' },
  { key: 'admin/dialogues', label: 'Dialogues', icon: 'message' },
  { key: 'admin/voice', label: 'Human Voice', icon: 'mic' },
  { key: 'admin/audio', label: 'Audio Library', icon: 'volume' },
  { key: 'admin/branding', label: 'Branding & Access', icon: 'sparkles' },
  { key: 'admin/activity', label: 'Activity & Backup', icon: 'shield' }
];

function brandMark(app) {
  if (app?.logo) return `<div class="brand-logo"><img src="${esc(app.logo)}" alt="${esc(app.appName || 'BOL CHAAL')} logo" /></div>`;
  return `<div class="brand-logo">${icon('mic')}</div>`;
}

function sidebar(routeName) {
  // Inside the admin area the admin sub-navigation already lists these sections.
  const isAdmin = state.user?.role === 'admin' && !routeName.startsWith('admin');
  return `
    <aside class="sidebar">
      <a class="brand" href="#/dashboard" style="text-decoration:none;color:inherit">
        ${brandMark(state.boot?.app)}
        <div>
          <div class="brand-name">${esc(state.boot?.app?.appName || 'BOL CHAAL')}</div>
          <div class="brand-sub">${esc(state.boot?.app?.appNameUrdu || 'بول چال')}</div>
        </div>
      </a>
      <nav class="nav">
        <div class="nav-label">Learn</div>
        ${NAV.map((n) => navItem(n, routeName)).join('')}
        ${isAdmin ? `<div class="nav-label">Super Admin</div>${ADMIN_NAV.map((n) => navItem(n, routeName)).join('')}` : ''}
      </nav>
      <div class="nav-spacer"></div>
      <div class="side-card">
        <strong>${state.user?.effectiveTier === 'paid' ? 'Paid access' : 'Free access'}</strong>
        ${state.user?.role === 'admin' ? 'You are the super admin.' : 'Learning content is free. The admin can grant paid access for advanced labs.'}
      </div>
      <div class="nav">
        ${navItem({ key: 'profile', label: 'Profile', icon: 'user' }, routeName)}
        ${navItem({ key: 'settings', label: 'Settings', icon: 'settings' }, routeName)}
      </div>
    </aside>`;
}

function navItem(item, routeName) {
  const isActive = routeName === item.key || (item.key !== 'admin' && routeName.startsWith(item.key + '/'));
  return `<a class="nav-item ${isActive ? 'active' : ''}" href="#/${item.key}">
    ${icon(item.icon)}<span>${esc(item.label)}</span>
  </a>`;
}

function bottomNav(routeName) {
  const items = [
    { key: 'dashboard', label: 'Home', icon: 'home' },
    { key: 'course', label: 'Course', icon: 'book' },
    { key: 'translate', label: 'Speak', icon: 'mic' },
    { key: 'practice', label: 'Practice', icon: 'headphones' },
    { key: 'profile', label: 'Profile', icon: 'user' }
  ];
  return `<nav class="bottom-nav">
    ${items
      .map(
        (i) => `<a href="#/${i.key}" class="${routeName === i.key ? 'active' : ''}">
          ${icon(i.icon)}<span>${esc(i.label)}</span>
        </a>`
      )
      .join('')}
  </nav>`;
}

function topbar(title, subtitle) {
  return `<div class="topbar">
    <div class="mobile-brand">
      ${brandMark(state.boot?.app)}
      <div class="brand-name">${esc(state.boot?.app?.appName || 'BOL CHAAL')}</div>
    </div>
    <div class="hide-mobile">
      <h1>${esc(title)}</h1>
      ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
    </div>
    <div class="topbar-actions">
      <button class="btn icon ghost" id="lang-toggle" title="Learning language" aria-label="Change learning language">${icon('globe')}</button>
      <button class="btn icon ghost" id="theme-toggle" title="Theme" aria-label="Toggle theme">${icon(state.theme === 'light' ? 'moon' : 'sun')}</button>
      <a class="user-chip" href="#/profile">
        ${avatar(state.user)}
        <span class="who"><b>${esc(state.user?.name || '')}</b><span>${state.user?.effectiveTier === 'paid' ? 'Paid' : 'Free'} · ${esc(state.lang === 'sk' ? 'Saraiki' : 'Urdu')}</span></span>
      </a>
    </div>
  </div>`;
}

function mountShell(routeName, title, subtitle) {
  const variant = routeName.startsWith('admin') ? ' admin-mode' : '';
  appEl.innerHTML = `<div class="shell${variant}">
    ${sidebar(routeName)}
    <main class="main">
      ${topbar(title, subtitle)}
      <div id="view" class="view-enter"></div>
    </main>
  </div>
  ${bottomNav(routeName)}`;
  wireChrome();
  return document.getElementById('view');
}

function wireChrome() {
  document.getElementById('theme-toggle')?.addEventListener('click', async () => {
    applyTheme(state.theme === 'light' ? 'dark' : 'light');
    const btn = document.getElementById('theme-toggle');
    if (btn) btn.innerHTML = icon(state.theme === 'light' ? 'moon' : 'sun');
    if (state.user) {
      try {
        await api('/api/me', { method: 'PATCH', body: { theme: state.theme } });
        state.user.theme = state.theme;
      } catch {
        /* theme still applies locally */
      }
    }
  });
  document.getElementById('lang-toggle')?.addEventListener('click', async () => {
    applyLang(state.lang === 'ur' ? 'sk' : 'ur');
    if (state.user) {
      try {
        const res = await api('/api/me', { method: 'PATCH', body: { lang: state.lang } });
        state.user = res.user;
      } catch {
        /* local only */
      }
    }
    toast(state.lang === 'sk' ? 'سرائیکی منتخب تھی ڳئی' : 'اردو منتخب ہو گئی', 'success');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

function mobileAuthBrand() {
  return `<div class="auth-brand-mobile">
    ${brandMark(state.boot?.app)}
    <div>
      <div class="brand-name">${esc(state.boot?.app?.appName || 'BOL CHAAL')}</div>
      <div class="brand-sub">${esc(state.boot?.app?.appNameUrdu || 'بول چال')}</div>
    </div>
  </div>`;
}

// ------------------------------------------------------------------ views
function welcomeView() {
  appEl.innerHTML = `
  <div class="auth-wrap">
    <section class="auth-art">
      <div class="brand" style="padding:0">
        ${brandMark(state.boot?.app)}
        <div>
          <div class="brand-name">BOL CHAAL</div>
          <div class="brand-sub">بول چال</div>
        </div>
      </div>
      <div style="position:relative;z-index:1">
        <h1>Speak your language.<br/>Answer in natural English.</h1>
        <p>An offline-first spoken English course built for Urdu and Saraiki speakers. 90 guided days, listening drills, real conversation practice and honest feedback.</p>
        <div class="points">
          <div class="point"><span class="dot">${icon('message')}</span><span><b>Meaning, not word-for-word</b>Type or speak a sentence and get the way people actually say it.</span></div>
          <div class="point"><span class="dot">${icon('volume')}</span><span><b>Free browser voices</b>Listen, repeat and record without paying for anything.</span></div>
          <div class="point"><span class="dot">${icon('shield')}</span><span><b>Your data stays here</b>Accounts, progress and admin content are stored in a local database.</span></div>
        </div>
      </div>
      <p style="font-size:0.6875rem;letter-spacing:.08em;color:var(--dim);position:relative;z-index:1;max-width:none">100% FREE · NO PAYMENTS · NO SUBSCRIPTIONS</p>
    </section>
    <section class="auth-form">
      <div class="auth-card">
        ${mobileAuthBrand()}
        <h2>Welcome</h2>
        <p class="lead">Choose your learning language first. You can change it later in Settings.</p>
        <div class="lang-pick" id="lang-pick">
          ${LANGS.map(
            (l) => `<button class="lang-opt ${state.lang === l.key ? 'active' : ''}" data-lang="${l.key}">
              <b>${esc(l.en)}</b><span>${esc(l.key === 'ur' ? 'اردو بول کر انگریزی سیکھیں' : 'سرائیکی ٻول کے انگریزی سِکھو')}</span>
              <span class="script">${esc(l.native)}</span>
            </button>`
          ).join('')}
        </div>
        <a class="btn primary block lg" href="#/register">Continue</a>
        <div class="auth-switch">Already have an account? <a href="#/login">Sign in</a></div>
        ${state.boot?.adminSetupPending ? `<div class="auth-switch"><a href="#/admin-setup">Set up the super admin</a></div>` : ''}
        <p class="field-hint center" style="margin-top:18px">BOL CHAAL stores accounts on this device's server. No card, no subscription, no paid API.</p>
      </div>
    </section>
  </div>`;
  appEl.querySelectorAll('[data-lang]').forEach((btn) =>
    btn.addEventListener('click', () => {
      applyLang(btn.dataset.lang);
      appEl.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('active', b === btn));
    })
  );
}

function authForm(mode) {
  const isRegister = mode === 'register';
  appEl.innerHTML = `
  <div class="auth-wrap">
    <section class="auth-art">
      <div class="brand" style="padding:0">${brandMark(state.boot?.app)}<div><div class="brand-name">BOL CHAAL</div><div class="brand-sub">بول چال</div></div></div>
      <div style="position:relative;z-index:1">
        <h1>${isRegister ? 'Start day one today.' : 'Welcome back.'}</h1>
        <p>${isRegister ? 'Your course, progress and voice practice are saved on this server. Free forever, no card needed.' : 'Pick up exactly where you stopped — progress and scores are saved.'}</p>
      </div>
      <p style="font-size:0.6875rem;letter-spacing:.08em;color:var(--dim);position:relative;z-index:1;max-width:none">BOL CHAAL · SPOKEN ENGLISH</p>
    </section>
    <section class="auth-form">
      <div class="auth-card">
        ${mobileAuthBrand()}
        <h2>${isRegister ? 'Create your account' : 'Sign in'}</h2>
        <p class="lead">${isRegister ? 'Use any email you can remember. It is only used to sign in to this app.' : 'Enter the email and password you registered with.'}</p>
        <form id="auth-form" novalidate>
          ${isRegister ? `<div class="field"><label for="name">Your name</label><input class="input" id="name" name="name" autocomplete="name" required minlength="2" placeholder="Ali Khan" /></div>` : ''}
          <div class="field"><label for="email">Email</label><input class="input" id="email" name="email" type="email" autocomplete="email" required placeholder="you@example.com" /></div>
          <div class="field"><label for="password">Password</label><input class="input" id="password" name="password" type="password" autocomplete="${isRegister ? 'new-password' : 'current-password'}" required minlength="8" placeholder="At least 8 characters" /></div>
          ${isRegister ? `<div class="field"><label for="level">Starting level</label><select class="select" id="level" name="level">
            ${(state.boot?.levels || []).map((l) => `<option value="${esc(l.key)}">${esc(pick(l.label))}</option>`).join('')}
          </select></div>` : ''}
          <div id="auth-error" class="field-error" style="margin:6px 0 10px"></div>
          <button class="btn primary block lg" type="submit">${isRegister ? 'Create account' : 'Sign in'}</button>
        </form>
        <div class="auth-switch">${isRegister ? 'Already registered?' : 'New here?'} <a href="#/${isRegister ? 'login' : 'register'}">${isRegister ? 'Sign in' : 'Create an account'}</a></div>
        <div class="auth-switch"><a href="#/welcome">Change learning language</a></div>
      </div>
    </section>
  </div>`;
  enhancePasswordFields(appEl);

  const form = document.getElementById('auth-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('auth-error');
    errBox.textContent = '';
    const data = new FormData(form);
    const body = Object.fromEntries(data.entries());
    if (isRegister) {
      if ((body.name || '').trim().length < 2) return (errBox.textContent = 'Please write your name.');
      if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(body.email || '')) return (errBox.textContent = 'That email does not look right.');
      if ((body.password || '').length < 8) return (errBox.textContent = 'Password needs at least 8 characters.');
      body.lang = state.lang;
    }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const res = await api(isRegister ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body });
      state.user = res.user;
      applyLang(res.user.lang);
      applyTheme(res.user.theme);
      toast(isRegister ? 'Account created. Welcome!' : `Welcome back, ${res.user.name}`, 'success');
      go('dashboard');
    } catch (err) {
      const fields = err.data?.message?.fields;
      if (fields?.length) {
        errBox.textContent = `Please check: ${fields.join(', ')}`;
      } else if (err.code === 'inactive') {
        // A deactivated account gets the renewal number as a WhatsApp link.
        errBox.innerHTML = errorHtml(err, 'en', body.email || state.user?.email);
      } else {
        errBox.textContent = errorText(err, 'en');
      }
    } finally {
      btn.disabled = false;
    }
  });
}

function adminSetupView() {
  appEl.innerHTML = `
  <div class="auth-wrap">
    <section class="auth-art">
      <div class="brand" style="padding:0">${brandMark(state.boot?.app)}<div><div class="brand-name">BOL CHAAL</div><div class="brand-sub">Super Admin</div></div></div>
      <div style="position:relative;z-index:1">
        <h1>One owner.<br/>One super admin.</h1>
        <p>This setup runs once. The key was printed in the server console and saved to <code>admin-setup-key.txt</code> in the project folder. Regular users can never become admins.</p>
      </div>
      <p style="font-size:0.6875rem;letter-spacing:.08em;color:var(--dim);position:relative;z-index:1;max-width:none">ADMIN SETUP · SERVER-SIDE AUTHORISATION</p>
    </section>
    <section class="auth-form">
      <div class="auth-card">
        ${mobileAuthBrand()}
        <h2>Create the super admin</h2>
        <p class="lead">Use a real email and a strong password. You will use these to sign in to the admin panel.</p>
        ${state.boot?.adminExists ? `<div class="note info">A super admin already exists. Please sign in instead.</div><div class="btn-row mt-2"><a class="btn" href="#/login">Go to sign in</a></div>` : `
        <form id="setup-form" novalidate>
          <div class="field"><label for="key">Setup key</label><input class="input" id="key" required placeholder="From the server console" autocomplete="off" /></div>
          <div class="field"><label for="name">Your name</label><input class="input" id="name" required minlength="2" placeholder="Owner name" /></div>
          <div class="field"><label for="email">Email</label><input class="input" id="email" type="email" required placeholder="owner@example.com" /></div>
          <div class="field"><label for="password">Password</label><input class="input" id="password" type="password" required minlength="8" placeholder="At least 8 characters" /></div>
          <div id="setup-error" class="field-error" style="margin:6px 0 10px"></div>
          <button class="btn primary block lg" type="submit">Create super admin</button>
        </form>`}
        <div class="auth-switch"><a href="#/welcome">Back to the app</a></div>
      </div>
    </section>
  </div>`;
  enhancePasswordFields(appEl);
  const form = document.getElementById('setup-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('setup-error');
    errBox.textContent = '';
    const body = {
      key: document.getElementById('key').value.trim(),
      name: document.getElementById('name').value.trim(),
      email: document.getElementById('email').value.trim(),
      password: document.getElementById('password').value
    };
    try {
      const res = await api('/api/admin/setup', { method: 'POST', body });
      state.user = res.user;
      await refreshBoot();
      toast('Super admin created', 'success');
      go('admin');
    } catch (err) {
      errBox.textContent = errorText(err, 'en');
    }
  });
}

// ------------------------------------------------------------------ dashboard
async function dashboardView() {
  const view = mountShell('dashboard', 'Dashboard', 'Your spoken English, one honest day at a time.');
  view.innerHTML = loadingBlock();
  let me;
  let course;
  try {
    [me, course] = await Promise.all([api('/api/me'), api('/api/course')]);
  } catch (err) {
    view.innerHTML = `<div class="card"><div class="empty">${icon('wifiOff')}<p>${errorHtml(err, state.lang, state.user?.email)}</p><button class="btn" id="retry">Try again</button></div></div>`;
    document.getElementById('retry')?.addEventListener('click', () => go('dashboard'));
    return;
  }
  state.user = me.user;
  const s = me.stats || {};
  const currentDay = course.days.find((d) => d.day === course.currentDay) || course.days[0];
  // The course list has no sentence text, so read today's first line from the day itself.
  let todayPhrase = null;
  try {
    const detail = await api(`/api/course/${currentDay.day}`);
    todayPhrase = detail.day?.sentences?.[0] || null;
  } catch {
    todayPhrase = null;
  }
  const todayDone = course.progress?.[String(currentDay.day)]?.status === 'completed';
  const dayTitle = localized(currentDay.title);
  const hour = greeting();

  view.innerHTML = `
  <section class="hero">
    <div class="hero-main">
      <span class="eyebrow">${esc(t('day'))} ${currentDay.day} / ${course.total} · ${esc(localized(currentDay.kindLabel))}</span>
      <div class="greeting">
        <a class="avatar-edit" href="#/profile" title="Edit your profile picture" aria-label="Edit your profile picture">
          ${avatar(me.user, 'lg')}
          <span class="cam">${icon('image')}</span>
        </a>
        <div>
          <h1 dir="ltr"><span dir="rtl">${esc(pick(hour))}</span>, ${esc(me.user.name.split(' ')[0])}</h1>
          <p>${esc(localized(currentDay.title))} · ${esc(localized(currentDay.levelLabel))}</p>
        </div>
      </div>
      <p class="hero-line">${esc(localized(currentDay.objective))}</p>
      <div class="flex-between" style="max-width:540px;margin-bottom:10px">
        <span class="small muted">Course progress</span>
        <span class="small" style="color:var(--accent);font-weight:700">${s.progressPercent || 0}%</span>
      </div>
      <div class="progress" style="max-width:540px;margin-bottom:22px"><span style="width:${s.progressPercent || 0}%"></span></div>
      <div class="hero-actions">
        <a class="btn primary lg" href="#/course/${currentDay.day}">${icon('play')} ${todayDone ? 'Review today' : t('continueLearning')}</a>
        <a class="btn ghost lg" href="#/course">${icon('book')} View the course</a>
      </div>
    </div>
    <div class="card hero-side">
      <div class="flex-between" style="align-items:center">
        ${progressRing(s.progressPercent || 0, '90 days')}
        <div class="stat-row grow" style="margin-left:14px">
          <div class="stat" style="padding:12px">
            <div class="label">Streak</div>
            <div class="value" style="font-size:1.25rem">${s.streak || 0}<small> ${s.streak === 1 ? 'day' : 'days'}</small></div>
          </div>
          <div class="stat" style="padding:12px">
            <div class="label">Minutes</div>
            <div class="value" style="font-size:1.25rem">${s.minutes || 0}</div>
          </div>
          <div class="stat" style="padding:12px">
            <div class="label">Lessons</div>
            <div class="value" style="font-size:1.25rem">${s.lessonsCompleted || 0}</div>
          </div>
          <div class="stat" style="padding:12px">
            <div class="label">Test score</div>
            <div class="value" style="font-size:1.25rem">${s.tests?.average || 0}%</div>
          </div>
        </div>
      </div>
      <hr class="divider" />
      <div class="flex-between">
        <div>
          <div class="small muted">${esc(t('day'))} ${currentDay.day} · ${esc(localized(currentDay.levelLabel))}</div>
          <div style="font-weight:650;margin-top:3px">${esc(dayTitle)}</div>
        </div>
        ${todayDone ? `<span class="badge success">Done</span>` : `<span class="badge">${esc(localized(currentDay.levelLabel))}</span>`}
      </div>
    </div>
  </section>

  <div class="section-title"><h2>Your learning space</h2><span class="hint">Six ways to practise today</span></div>
  <div class="feature-grid">
    <a class="feature feature--teal" href="#/course/${currentDay.day}">
      <span class="icon-tile">${icon('book')}</span>
      <b>${todayDone ? 'Review today' : 'Continue learning'}</b>
      <span>${esc(t('day'))} ${currentDay.day} · ${esc(dayTitle)}</span>
      <em>${todayDone ? 'Lesson done' : `${currentDay.minutes} min lesson`}</em>
      <span class="arrow">${icon('arrowRight')}</span>
    </a>
    <a class="feature feature--aqua" href="#/translate">
      <span class="icon-tile">${icon('mic')}</span>
      <b>Speak &amp; Translate</b>
      <span>${esc(state.lang === 'sk' ? 'Saraiki' : 'Urdu')} → natural conversational English</span>
      <em>Translator</em>
      <span class="arrow">${icon('arrowRight')}</span>
    </a>
    <a class="feature feature--sky" href="#/practice/listen">
      <span class="icon-tile">${icon('headphones')}</span>
      <b>Listening practice</b>
      <span>Train your ear, then reveal what was said</span>
      <em>7 modes</em>
      <span class="arrow">${icon('arrowRight')}</span>
    </a>
    <a class="feature feature--mint" href="#/practice/speak">
      <span class="icon-tile">${icon('volume')}</span>
      <b>Speaking practice</b>
      <span>Record your voice and compare with the model</span>
      <em>Speak</em>
      <span class="arrow">${icon('arrowRight')}</span>
    </a>
    <a class="feature feature--gold" href="#/grammar">
      <span class="icon-tile">${icon('layers')}</span>
      <b>Grammar</b>
      <span>13 topics with examples and a short quiz</span>
      <em>${s.grammarCompleted || 0}/${s.grammarTotal || 0} done</em>
      <span class="arrow">${icon('arrowRight')}</span>
    </a>
    <a class="feature feature--rose" href="#/test">
      <span class="icon-tile">${icon('target')}</span>
      <b>Daily test</b>
      <span>Ten questions, instant result, no pressure</span>
      <em>${s.tests?.count ? `${s.tests.average}% average` : 'Take a test'}</em>
      <span class="arrow">${icon('arrowRight')}</span>
    </a>
  </div>

  <div class="grid cols-2 mt-3 align-start">
  <div class="card">
    <div class="card-head"><div><h2>${esc(t('continueLearning'))}</h2><p>Where you are going next</p></div><a class="btn sm ghost" href="#/course">All days</a></div>
    <div class="list">
        ${course.days
          .filter((d) => d.day >= Math.max(1, course.currentDay - 2) && d.day <= course.currentDay + 3)
          .map(
            (d) => `<a class="list-row" href="#/course/${d.day}" ${d.locked ? 'aria-disabled="true"' : ''}>
              <span class="icon-badge">${d.locked ? icon('lock') : d.day === course.currentDay ? icon('play') : icon('book')}</span>
              <span class="grow"><span class="title">${esc(localized(d.title))}</span><span class="sub">${esc(t('day'))} ${d.day} · ${esc(localized(d.levelLabel))} · ${d.minutes} min</span></span>
              ${course.progress?.[String(d.day)]?.status === 'completed' ? `<span class="badge success">Done</span>` : d.locked ? `<span class="badge">Paid</span>` : `<span class="badge soft">Open</span>`}
            </a>`
          )
          .join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div><h2>This week</h2><p>Days you practised</p></div><span class="badge soft">${s.streak || 0} day streak</span></div>
      <div class="flex" style="align-items:flex-end;gap:8px;height:110px;padding:6px 0">
        ${(s.week || [])
          .map((d) => {
            const max = Math.max(...(s.week || []).map((w) => w.count), 1);
            const h = Math.max(6, Math.round((d.count / max) * 88));
            return `<div style="flex:1;text-align:center">
              <div title="${d.count} activities" style="height:${h}px;border-radius:8px 8px 4px 4px;background:linear-gradient(180deg,var(--accent),var(--primary-2));opacity:${d.count ? 1 : 0.25}"></div>
              <div style="font-size:0.5625rem;color:var(--dim);margin-top:6px">${esc(new Date(d.date).toLocaleDateString(undefined, { weekday: 'narrow' }))}</div>
            </div>`;
          })
          .join('')}
      </div>
      <hr class="divider" />
      <div class="flex-between">
        <div class="small muted">Tests taken</div><div><b>${s.tests?.count || 0}</b></div>
      </div>
      <div class="flex-between mt-1">
        <div class="small muted">Grammar topics done</div><div><b>${s.grammarCompleted || 0}/${s.grammarTotal || 0}</b></div>
      </div>
    </div>
  </div>

  <div class="grid cols-2 mt-3 align-start">
  <div class="card">
    <div class="card-head"><div><h2>Today's phrase</h2><p>Listen, then repeat it aloud</p></div><a class="btn sm ghost" href="#/translate">Open translator</a></div>
    <div class="sentence" style="margin:0">
      ${todayPhrase
        ? `<div class="en">${esc(todayPhrase.en)}</div>
      <div class="ur">${esc(todayPhrase.ur || '')}</div>
      <div class="sk">${esc(todayPhrase.sk || '')}</div>
      <div class="row">
        ${voice.voiceControls(todayPhrase.en, `course:${currentDay.day}:0`)}
      </div>`
        : `<div class="empty">Today's line is in the lesson. Open it to listen and repeat.</div>`}
    </div>
  </div>

  <div class="card">
    <div class="card-head"><div><h2>Recent activity</h2><p>Saved on this server</p></div><a class="btn sm ghost" href="#/profile">Profile</a></div>
    <div class="list">
      ${(me.history || []).length ? '' : '<div class="empty">No activity yet. Finish your first lesson to start your history.</div>'}
    </div>
    <div id="recent-list"></div>
  </div>
  </div>
  `;

  wireSayButtons(view);
  if ((me.history || []).length) {
    const list = document.createElement('div');
    list.className = 'list';
    list.innerHTML = me.history
      .slice(0, 8)
      .map(
        (h) => `<div class="list-row"><span class="icon-badge">${icon(h.type.includes('complete') ? 'check' : 'clock')}</span>
          <span class="grow"><span class="title">${esc(humanType(h.type))}</span><span class="sub">${esc(h.detail || '')}</span></span>
          <span class="small dim">${esc(fmtDate(h.created_at))}</span></div>`
      )
      .join('');
    document.getElementById('recent-list').replaceWith(list);
  }
}

function humanType(type = '') {
  const map = {
    register: 'Account created',
    login: 'Signed in',
    course_complete: 'Lesson completed',
    grammar_complete: 'Grammar completed',
    custom_complete: 'Test completed',
    translate: 'Translation practised',
    script_course: 'Script turned into a course',
    profile_update: 'Profile updated',
    password_change: 'Password changed',
    admin_user_update: 'Admin changed a user',
    admin_lesson_create: 'Admin added a lesson',
    admin_lesson_update: 'Admin edited a lesson',
    admin_lesson_delete: 'Admin deleted a lesson',
    admin_branding: 'Branding updated',
    admin_audio_upload: 'Audio uploaded',
    admin_voice_upload: 'Human voice recording added',
    admin_voice_update: 'Human voice recording edited',
    admin_voice_delete: 'Human voice recording deleted',
    admin_export: 'Backup exported'
  };
  return map[type] || type.replace(/_/g, ' ');
}

export function wireSayButtons(root = document) {
  voice.refreshVoiceBoxes(root);
}

// ------------------------------------------------------------------ settings
async function settingsView() {
  const view = mountShell('settings', 'Settings', 'Language, voice, theme and app information.');
  view.innerHTML = `<div class="grid cols-2">
    <div class="card">
      <div class="card-head"><div><h2>Learning language</h2><p>Changes instructions and meanings across the app.</p></div></div>
      <div class="lang-pick">
        ${LANGS.map(
          (l) => `<button class="lang-opt ${state.lang === l.key ? 'active' : ''}" data-set-lang="${l.key}">
            <b>${esc(l.en)}</b><span>${esc(l.native)}</span>
            <span class="script">${l.key === 'ur' ? 'اردو' : 'سرائیکی'}</span>
          </button>`
        ).join('')}
      </div>
      <div class="field mt-2"><label for="level-sel">Learning level</label>
        <select class="select" id="level-sel">
          ${(state.boot?.levels || []).map((l) => `<option value="${esc(l.key)}" ${state.user.level === l.key ? 'selected' : ''}>${esc(pick(l.label))}</option>`).join('')}
        </select>
        <span class="field-hint">Used to filter practice and recommend lessons. Content is not hidden, only sorted.</span>
      </div>
      <div class="field"><label for="theme-sel">Appearance</label>
        <select class="select" id="theme-sel">
          <option value="dark" ${state.theme === 'dark' ? 'selected' : ''}>Dark teal (default)</option>
          <option value="light" ${state.theme === 'light' ? 'selected' : ''}>Light</option>
        </select>
      </div>
      <hr class="divider" />
      <div class="form-grid">
        <div class="field"><label for="bg-hex">Background colour</label>
          <div class="color-pair">
            <input type="color" id="bg-swatch" value="${esc(state.user?.bgColor || (state.theme === 'light' ? '#eef4fb' : '#04070f'))}" aria-label="Background colour picker" />
            <input class="input" id="bg-hex" value="${esc(state.user?.bgColor || '')}" placeholder="Theme" maxlength="7" spellcheck="false" />
          </div></div>
        <div class="field"><label for="text-hex">Font colour</label>
          <div class="color-pair">
            <input type="color" id="text-swatch" value="${esc(state.user?.textColor || (state.theme === 'light' ? '#061727' : '#eef8fb'))}" aria-label="Font colour picker" />
            <input class="input" id="text-hex" value="${esc(state.user?.textColor || '')}" placeholder="Theme" maxlength="7" spellcheck="false" />
          </div></div>
      </div>
      <span class="field-hint">Saved with your account and applied every time you sign in. Leave a box empty, or press Reset, to keep the app theme.</span>
      <div class="btn-row mt-1">
        <button class="btn sm primary" id="save-colors" type="button">${icon('check')} Save colours</button>
        <button class="btn sm ghost" id="reset-colors" type="button">Reset to theme</button>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div><h2>Human voice audio</h2><p>Real male recordings uploaded by the admin play first. Lines with no recording yet can use the free device voice.</p></div>
        <div class="voice-head-actions">
          <span class="badge soft" id="voice-count">—</span>
          <button class="btn sm ghost" id="voice-card-toggle" aria-expanded="true" aria-controls="voice-settings-body">Hide</button>
        </div>
      </div>
      <div id="voice-settings-body">
        <div class="note info">A real recording always wins. When a line has no recording yet, the free device voice reads it and the badge says <b>“not a human recording”</b> — nothing is ever passed off as a human recording.</div>
        <label class="checkbox mt-2" for="device-voice-toggle">
          <input type="checkbox" id="device-voice-toggle" ${voice.deviceVoiceEnabled() ? 'checked' : ''}>
          <span>Use the device voice when no human recording exists</span>
        </label>
        <div class="field-hint" id="device-voice-hint"></div>
        <div class="field mt-2"><label for="speed-sel">Default playback speed</label>
          <select class="select" id="speed-sel">
            <option value="1">Normal (1×)</option>
            <option value="0.72">Slow (0.7×)</option>
          </select>
          <span class="field-hint">Slow playback stretches the real recording without changing the voice.</span>
        </div>
        <div class="btn-row">
          <button class="btn sm" id="voice-sample">${icon('volume')} Play a sample</button>
          <a class="btn sm ghost" href="#/practice/listen">Listening practice</a>
        </div>
        <div id="voice-status" class="mt-2"></div>
      </div>
    </div>
  </div>

  <div class="grid cols-2 mt-3">
    <div class="card">
      <div class="card-head"><div><h2>Install as an app</h2><p>Works offline for lessons you have opened.</p></div></div>
      <p class="small muted">BOL CHAAL is a Progressive Web App. Install it from your browser menu, or use the button below when your browser offers it.</p>
      <div class="btn-row mt-2">
        <button class="btn primary" id="install-btn">${icon('download')} Install app</button>
        <a class="btn ghost" href="#/profile">Profile settings</a>
      </div>
      <div id="install-status" class="field-hint mt-1"></div>
    </div>
    <div class="card">
      <div class="card-head"><div><h2>App information</h2><p>${esc(state.boot?.app?.appName || 'BOL CHAAL')} v${esc(state.boot?.app?.version || '1.0.0')}</p></div></div>
      <div class="list">
        <div class="list-row"><span class="grow"><span class="title">Phrase engine</span><span class="sub">${state.boot?.app?.bank?.ur || 0} Urdu + ${state.boot?.app?.bank?.sk || 0} Saraiki phrases, all offline</span></span></div>
        <div class="list-row"><span class="grow"><span class="title">Speech</span><span class="sub">Recorded human male voices, no paid voice API</span></span></div>
        <div class="list-row"><span class="grow"><span class="title">Storage</span><span class="sub">Local SQLite server on this machine</span></span></div>
        <div class="list-row"><span class="grow"><span class="title">Account</span><span class="sub">${esc(state.user?.email || '')} · ${esc(state.user?.role || 'user')}</span></span></div>
      </div>
      <div class="btn-row mt-2">
        <button class="btn danger" id="logout-btn">${icon('logout')} Sign out</button>
      </div>
    </div>
  </div>`;

  view.querySelectorAll('[data-set-lang]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      applyLang(btn.dataset.setLang);
      await api('/api/me', { method: 'PATCH', body: { lang: state.lang } }).catch(() => {});
      toast('Learning language updated', 'success');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    })
  );

  document.getElementById('level-sel')?.addEventListener('change', async (e) => {
    try {
      const res = await api('/api/me', { method: 'PATCH', body: { level: e.target.value } });
      state.user = res.user;
      toast('Level updated', 'success');
    } catch {
      toast('Could not save the level', 'error');
    }
  });

  document.getElementById('theme-sel')?.addEventListener('change', async (e) => {
    applyTheme(e.target.value);
    await api('/api/me', { method: 'PATCH', body: { theme: state.theme } }).catch(() => {});
  });

  // Personal background + font colour, saved on the account (see store.js).
  const bgSwatch = document.getElementById('bg-swatch');
  const bgHex = document.getElementById('bg-hex');
  const textSwatch = document.getElementById('text-swatch');
  const textHex = document.getElementById('text-hex');
  const HEX6 = /^#[0-9a-fA-F]{6}$/;

  const preview = () => {
    // Start from the brand colours, then layer the learner's own choice on top,
    // so clearing a box falls back cleanly to the theme instead of sticking.
    applyBranding(state.boot?.app);
    applyUserAppearance({
      bgColor: HEX6.test(bgHex.value.trim()) ? bgHex.value.trim() : '',
      textColor: HEX6.test(textHex.value.trim()) ? textHex.value.trim() : ''
    });
  };
  const pairSwatch = (swatch, hex) => {
    if (!swatch || !hex) return;
    swatch.addEventListener('input', () => {
      hex.value = swatch.value;
      preview();
    });
    hex.addEventListener('input', () => {
      if (HEX6.test(hex.value.trim())) {
        swatch.value = hex.value.trim();
        preview();
      }
    });
  };
  pairSwatch(bgSwatch, bgHex);
  pairSwatch(textSwatch, textHex);

  const persistColors = async () => {
    const bgColor = HEX6.test(bgHex.value.trim()) ? bgHex.value.trim() : '';
    const textColor = HEX6.test(textHex.value.trim()) ? textHex.value.trim() : '';
    if ((bgHex.value.trim() && !bgColor) || (textHex.value.trim() && !textColor)) {
      toast('Use a six-digit hex code, for example #04070f', 'error');
      return;
    }
    try {
      const res = await api('/api/me', { method: 'PATCH', body: { bgColor, textColor } });
      state.user = res.user;
      bgHex.value = res.user.bgColor || '';
      textHex.value = res.user.textColor || '';
      preview();
      toast('Appearance saved', 'success');
    } catch (err) {
      toast(errorText(err, state.lang), 'error');
      preview();
    }
  };

  document.getElementById('save-colors')?.addEventListener('click', persistColors);
  document.getElementById('reset-colors')?.addEventListener('click', async () => {
    bgHex.value = '';
    textHex.value = '';
    await persistColors();
  });

  const voiceBody = document.getElementById('voice-settings-body');
  const voiceToggle = document.getElementById('voice-card-toggle');
  if (voiceBody && voiceToggle) {
    let hidden = false;
    try {
      hidden = localStorage.getItem('bc_voice_card_hidden') === '1';
    } catch {
      hidden = false;
    }
    const paintVoiceCard = () => {
      voiceBody.classList.toggle('hidden', hidden);
      voiceToggle.textContent = hidden ? 'Show' : 'Hide';
      voiceToggle.setAttribute('aria-expanded', String(!hidden));
    };
    paintVoiceCard();
    voiceToggle.addEventListener('click', () => {
      hidden = !hidden;
      try {
        localStorage.setItem('bc_voice_card_hidden', hidden ? '1' : '0');
      } catch {
        /* private mode */
      }
      paintVoiceCard();
    });
  }

  const speedSelect = document.getElementById('speed-sel');
  if (speedSelect) {
    speedSelect.value = String(voice.defaultRate());
    speedSelect.addEventListener('change', () => {
      voice.setDefaultRate(Number(speedSelect.value));
      toast('Default speed saved', 'success');
    });
  }

  const deviceToggle = document.getElementById('device-voice-toggle');
  const paintDeviceHint = () => {
    const hint = document.getElementById('device-voice-hint');
    if (!hint) return;
    if (!voice.deviceVoiceName()) {
      hint.textContent = 'This browser has no English voice installed, so the device voice is unavailable here.';
    } else if (voice.deviceVoiceEnabled()) {
      hint.textContent = `Using “${voice.deviceVoiceName()}” from this device. Synthetic — replace it by uploading real recordings.`;
    } else {
      hint.textContent = 'Off: lines with no recording show “Human audio not available yet”.';
    }
  };
  paintDeviceHint();
  deviceToggle?.addEventListener('change', () => {
    voice.setDeviceVoiceEnabled(deviceToggle.checked);
    paintDeviceHint();
    toast(deviceToggle.checked ? 'Device voice on' : 'Device voice off', 'success');
  });

  document.getElementById('voice-sample')?.addEventListener('click', async () => {
    await voice.ensureManifest();
    const clip = voice.sampleClip();
    if (clip) {
      voice.playClip(clip, { rate: voice.defaultRate() });
      return;
    }
    if (voice.deviceVoiceReady()) {
      voice.playText('Good morning. How are you today?', '', { rate: voice.defaultRate() });
      return;
    }
    toast('No human recordings have been uploaded yet, and the device voice is unavailable.', '');
  });

  voice.ensureManifest().then(() => {
    const stats = voice.voiceStats();
    const count = document.getElementById('voice-count');
    if (count) count.textContent = stats.recorded ? `${stats.recorded} recording${stats.recorded === 1 ? '' : 's'}` : 'Not uploaded yet';
    const status = document.getElementById('voice-status');
    if (status) {
      if (stats.recorded) {
        status.innerHTML = `<div class="note info">${stats.recorded} sentence${stats.recorded === 1 ? ' has' : 's have'} a recorded human male voice. Playback, pause, replay, repeat and slow speed all use the same real recording.</div>`;
      } else if (voice.deviceVoiceReady()) {
        status.innerHTML = `<div class="note">No human recordings are uploaded yet. Every line currently plays with the device voice, marked “not a human recording”. Your admin can replace them with real recordings in Admin → Human voice.</div>`;
      } else {
        status.innerHTML = `<div class="note">No human recordings are uploaded yet, and this browser has no English device voice. Read each line aloud and use the record button to compare your own voice. Your admin can add recordings in Admin → Human voice.</div>`;
      }
    }
  });

  const installBtn = document.getElementById('install-btn');
  const status = document.getElementById('install-status');
  const setInstallStatus = () => {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      status.textContent = 'Already installed on this device.';
      installBtn.disabled = true;
    } else if (!state.installPrompt) {
      status.textContent = 'Your browser did not offer installation yet. Use the browser menu → “Install app” / “Add to Home screen”.';
    }
  };
  setInstallStatus();
  installBtn?.addEventListener('click', async () => {
    if (!state.installPrompt) return setInstallStatus();
    state.installPrompt.prompt();
    const choice = await state.installPrompt.userChoice;
    status.textContent = choice.outcome === 'accepted' ? 'Installing…' : 'Installation dismissed.';
    state.installPrompt = null;
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    state.user = null;
    go('welcome');
  });
}

// ------------------------------------------------------------------ router
const PUBLIC = new Set(['welcome', 'login', 'register', 'admin-setup']);

function pageMeta(name) {
  const map = {
    dashboard: ['Dashboard', 'Your spoken English, one honest day at a time.'],
    translate: ['Speak & Translate', 'Say it in Urdu or Saraiki — get natural English.'],
    course: ['90-Day Course', 'Beginner to advanced, one guided day at a time.'],
    practice: ['Practice', 'Listening, speaking, repetition and pronunciation.'],
    grammar: ['Grammar', 'Grammar learned through everyday examples.'],
    script: ['Script to Course', 'Turn your own writing into lessons.'],
    test: ['Tests', 'Check what you actually remember.'],
    profile: ['Profile', 'Your account, progress and history.'],
    settings: ['Settings', 'Language, voice, theme and app information.'],
    admin: ['Super Admin', 'Owner controls. Every change is saved in the database.']
  };
  if (name.startsWith('admin')) return ['Super Admin', 'Owner controls. Every change is saved in the database.'];
  return map[name] || ['BOL CHAAL', ''];
}

// A hosted copy can lose its API (the server or its proxy is down, or the link is a
// private Vercel deployment that redirects to a login page), so the `bun run start`
// hint is only useful when the app really is running on this computer.
const LIVE_ORIGIN = 'https://bolchaal-ipeo.vercel.app';

function bootErrorHtml() {
  const host = location.hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  const mainHost = new URL(LIVE_ORIGIN).hostname;
  const privateLink = !local && host.endsWith('.vercel.app') && host !== mainHost;
  const hint = local
    ? 'Is it still running? Start it with <code>bun run start</code> and reload.'
    : 'Check your internet connection, then try again in a minute.';
  const link = privateLink
    ? `<p class="boot-hint">This is a private preview link, not the live site. <a href="${LIVE_ORIGIN}">Open the main site</a>.</p>`
    : '';
  return `<div class="boot"><p>Cannot reach the server at ${esc(location.origin)}.</p><p class="boot-hint">${hint}</p>${link}<button class="btn" onclick="location.reload()">Retry</button></div>`;
}

async function renderRoute() {
  if (!state.boot) {
    try {
      await refreshBoot();
    } catch {
      appEl.innerHTML = bootErrorHtml();
      return;
    }
  }
  const raw = location.hash.replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean);
  const name = parts[0] || 'dashboard';
  const appName = state.boot?.app?.appName || 'BOL CHAAL';
  const viewTitle = pageMeta(name)[0];
  document.title = viewTitle === appName ? appName : `${viewTitle} · ${appName}`;

  if (!state.user) {
    if (name === 'admin-setup') return adminSetupView();
    if (name === 'login' || name === 'register') return authForm(name);
    return welcomeView();
  }
  if (PUBLIC.has(name)) {
    // admin-setup stays reachable while signed in: the setup key is still required
    // and the server refuses it once a super admin exists.
    if (name === 'admin-setup') return adminSetupView();
    go('dashboard');
    return;
  }

  try {
    if (name === 'dashboard') return await dashboardView();
    if (name === 'translate') return await renderTranslate(mountShell(name, ...pageMeta(name)));
    if (name === 'course' && parts[1]) return await renderLesson(mountShell(name, ...pageMeta(name)), Number(parts[1]));
    if (name === 'course') return await renderCourse(mountShell(name, ...pageMeta(name)));
    if (name === 'practice') return await renderPractice(mountShell(name, ...pageMeta(name)), parts[1] || 'listen');
    if (name === 'grammar' && parts[1]) return await renderGrammarTopic(mountShell(name, ...pageMeta(name)), parts[1]);
    if (name === 'grammar') return await renderGrammar(mountShell(name, ...pageMeta(name)));
    if (name === 'script' && parts[1]) return await renderScriptCourse(mountShell(name, ...pageMeta(name)), Number(parts[1]));
    if (name === 'script') return await renderScript(mountShell(name, ...pageMeta(name)));
    if (name === 'test') return await renderTest(mountShell(name, ...pageMeta(name)));
    if (name === 'profile') return await renderProfile(mountShell(name, ...pageMeta(name)));
    if (name === 'settings') return await settingsView();
    if (name === 'admin-setup') return adminSetupView();
    if (name.startsWith('admin')) {
      if (state.user.role !== 'admin') {
        const view = mountShell('dashboard', 'Not available', '');
        view.innerHTML = `<div class="card"><div class="empty">${icon('lock')}<p>This area is for the super admin only.</p><a class="btn" href="#/dashboard">Back to dashboard</a></div></div>`;
        return;
      }
      return await renderAdmin(mountShell(name, ...pageMeta(name)), parts);
    }
    return go('dashboard');
  } catch (err) {
    if (err?.status === 401) {
      state.user = null;
      return go('welcome');
    }
    const view = document.getElementById('view');
    if (view) {
      view.innerHTML = `<div class="card"><div class="empty">${icon('alert')}<p>${errorHtml(err, state.lang, state.user?.email)}</p><button class="btn" id="retry-view">Try again</button></div></div>`;
      document.getElementById('retry-view')?.addEventListener('click', () => window.dispatchEvent(new HashChangeEvent('hashchange')));
    }
  }
}

window.addEventListener('hashchange', () => window.scrollTo({ top: 0 }));
window.addEventListener('hashchange', renderRoute);
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.installPrompt = e;
});
window.addEventListener('DOMContentLoaded', () => {});

async function start() {
  try {
    await refreshBoot();
  } catch {
    appEl.innerHTML = bootErrorHtml();
    return;
  }
  if (!location.hash) {
    location.hash = state.user ? '#/dashboard' : '#/welcome';
  }
  await renderRoute();
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

start();

export { renderRoute, wireSayButtons as sayButtons, humanType };
