import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, avatar, toast, loadingBlock, fmtDate, fmtDateTime, progressRing, enhancePasswordFields } from '../ui.js';
import { t, LANGS, pick } from '../i18n.js';
import { state, localized, applyLang, go } from '../store.js';

export async function renderProfile(view) {
  view.innerHTML = loadingBlock();
  let me;
  let stats;
  try {
    [me, stats] = await Promise.all([api('/api/me'), api('/api/stats')]);
  } catch (err) {
    view.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, state.lang, state.user?.email)}</div></div>`;
    return;
  }
  state.user = me.user;
  const s = me.stats || stats.stats || {};
  const user = me.user;

  view.innerHTML = `
  <div class="hero" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))">
    <div class="hero-main">
      <div class="greeting">
        ${avatar(user, 'xl')}
        <div>
          <h1>${esc(user.name)}</h1>
          <p>${esc(user.email)} · ${esc(user.role === 'admin' ? 'Super admin' : 'Learner')}</p>
          <div class="chip-row mt-1">
            <span class="badge ${user.effectiveTier === 'paid' ? 'gold' : 'soft'}">${user.effectiveTier === 'paid' ? 'Paid access' : 'Free access'}</span>
            <span class="badge soft">${esc(state.lang === 'sk' ? 'Saraiki → English' : 'Urdu → English')}</span>
            <span class="badge soft">${esc(localized((state.boot?.levels || []).find((l) => l.key === user.level)?.label))}</span>
          </div>
        </div>
      </div>
      <div class="btn-row">
        <button class="btn" id="avatar-btn">${icon('image')} Change picture</button>
        <a class="btn ghost" href="#/settings">${icon('settings')} Settings</a>
        ${user.role === 'admin' ? `<a class="btn gold" href="#/admin">${icon('shield')} Super admin</a>` : ''}
      </div>
      <input type="file" id="avatar-file" accept="image/png,image/jpeg,image/webp" class="hidden" />
      <p class="field-hint mt-1">The picture is stored with your account on this server. Images are resized in the browser before saving.</p>
    </div>
    <div class="card">
      <div class="flex-between">
        ${progressRing(s.progressPercent || 0, 'course')}
        <div class="stat-row grow" style="margin-left:14px">
          <div class="stat" style="padding:12px"><div class="label">Lessons</div><div class="value" style="font-size:1.25rem">${s.lessonsCompleted || 0}</div></div>
          <div class="stat" style="padding:12px"><div class="label">Streak</div><div class="value" style="font-size:1.25rem">${s.streak || 0}</div></div>
          <div class="stat" style="padding:12px"><div class="label">Minutes</div><div class="value" style="font-size:1.25rem">${s.minutes || 0}</div></div>
          <div class="stat" style="padding:12px"><div class="label">Avg score</div><div class="value" style="font-size:1.25rem">${s.tests?.average || 0}%</div></div>
        </div>
      </div>
      <hr class="divider" />
      <div class="flex-between small"><span class="muted">Member since</span><b>${esc(fmtDate(user.createdAt))}</b></div>
      <div class="flex-between small mt-1"><span class="muted">Last sign-in</span><b>${esc(fmtDateTime(user.lastLogin))}</b></div>
    </div>
  </div>

  <div class="grid cols-2 mt-3">
    <div class="card">
      <div class="card-head"><div><h2>Edit profile</h2><p>Your changes are saved immediately.</p></div></div>
      <form id="profile-form">
        <div class="field"><label for="p-name">Name</label><input class="input" id="p-name" value="${esc(user.name)}" minlength="2" maxlength="60" required /></div>
        <div class="field"><label for="p-email">Email (sign-in id)</label><input class="input" id="p-email" value="${esc(user.email)}" disabled /></div>
        <div class="form-grid">
          <div class="field"><label for="p-lang">Learning language</label>
            <select class="select" id="p-lang">
              ${LANGS.map((l) => `<option value="${l.key}" ${state.lang === l.key ? 'selected' : ''}>${esc(l.en)}</option>`).join('')}
            </select></div>
          <div class="field"><label for="p-level">Level</label>
            <select class="select" id="p-level">
              ${(state.boot?.levels || []).map((l) => `<option value="${esc(l.key)}" ${user.level === l.key ? 'selected' : ''}>${esc(pick(l.label))}</option>`).join('')}
            </select></div>
        </div>
        <div id="profile-error" class="field-error"></div>
        <button class="btn primary" type="submit">${icon('check')} Save changes</button>
      </form>
    </div>

    <div class="card">
      <div class="card-head"><div><h2>Change password</h2><p>Minimum 8 characters.</p></div></div>
      <form id="password-form">
        <div class="field"><label for="p-current">Current password</label><input class="input" id="p-current" type="password" autocomplete="current-password" required /></div>
        <div class="field"><label for="p-new">New password</label><input class="input" id="p-new" type="password" autocomplete="new-password" minlength="8" required /></div>
        <div id="password-error" class="field-error"></div>
        <button class="btn" type="submit">${icon('lock')} Update password</button>
      </form>
      <hr class="divider" />
      <div class="btn-row">
        <button class="btn ghost" id="signout">${icon('logout')} Sign out</button>
      </div>
    </div>
  </div>

  <div class="grid cols-2 mt-3">
    <div class="card">
      <div class="card-head"><div><h2>Test results</h2><p>Last ${Math.min((stats.results || []).length, 30)} results</p></div></div>
      <div class="table-wrap">
        <table class="tbl"><thead><tr><th>When</th><th>Type</th><th>Score</th></tr></thead><tbody>
          ${(stats.results || []).length
            ? (stats.results || [])
                .slice(0, 12)
                .map((r) => `<tr><td>${esc(fmtDate(r.created_at))}</td><td>${esc(r.kind)}</td><td>${r.score}/${r.total}</td></tr>`)
                .join('')
            : `<tr><td colspan="3" class="muted">No results yet.</td></tr>`}
        </tbody></table>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div><h2>Learning history</h2><p>Everything is stored on this server</p></div></div>
      <div class="list">
        ${(stats.history || []).length
          ? (stats.history || [])
              .slice(0, 14)
              .map(
                (h) => `<div class="list-row"><span class="icon-badge">${icon(h.type.includes('complete') ? 'check' : 'clock')}</span>
              <span class="grow"><span class="title">${esc(h.type.replace(/_/g, ' '))}</span><span class="sub">${esc(h.detail || '')}</span></span>
              <span class="small dim">${esc(fmtDate(h.created_at))}</span></div>`
              )
              .join('')
          : `<div class="empty">No history yet.</div>`}
      </div>
    </div>
  </div>`;

  enhancePasswordFields(view);

  document.getElementById('avatar-btn')?.addEventListener('click', () => document.getElementById('avatar-file').click());
  document.getElementById('avatar-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast('Please choose an image file.', 'error');
    try {
      const dataUrl = await resizeImage(file, 320);
      const res = await api('/api/me', { method: 'PATCH', body: { avatar: dataUrl } });
      state.user = res.user;
      toast('Profile picture updated', 'success');
      go('profile');
    } catch (err) {
      toast(errorText(err, state.lang), 'error');
    }
  });

  document.getElementById('profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('profile-error');
    errBox.textContent = '';
    const name = document.getElementById('p-name').value.trim();
    const lang = document.getElementById('p-lang').value;
    const level = document.getElementById('p-level').value;
    if (name.length < 2) {
      errBox.textContent = 'Name needs at least two characters.';
      return;
    }
    try {
      const res = await api('/api/me', { method: 'PATCH', body: { name, lang, level } });
      state.user = res.user;
      applyLang(lang);
      toast('Profile saved', 'success');
      go('profile');
    } catch (err) {
      errBox.textContent = errorText(err, state.lang);
    }
  });

  document.getElementById('password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('password-error');
    errBox.textContent = '';
    const current = document.getElementById('p-current').value;
    const next = document.getElementById('p-new').value;
    if (next.length < 8) {
      errBox.textContent = 'New password needs at least 8 characters.';
      return;
    }
    try {
      await api('/api/me/password', { method: 'POST', body: { current, next } });
      document.getElementById('password-form').reset();
      toast('Password updated', 'success');
    } catch (err) {
      errBox.textContent = errorText(err, state.lang);
    }
  });

  document.getElementById('signout')?.addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    state.user = null;
    go('welcome');
  });

  void t;
}

function resizeImage(file, max) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode_failed'));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
