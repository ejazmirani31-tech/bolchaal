import { api, errorText, errorHtml } from '../api.js';
import { icon, esc, toast, loadingBlock, openModal, confirmDialog, fmtDate, fmtDateTime, avatar } from '../ui.js';
import { state, localized, go, applyBrandColors } from '../store.js';
import { LANGS, pick } from '../i18n.js';
import * as voice from '../voice.js';
import * as speech from '../speech.js';

const TABS = [
  { key: 'admin', label: 'Overview', icon: 'chart' },
  { key: 'admin/users', label: 'Users & Access', icon: 'users' },
  { key: 'admin/lessons', label: 'Course Lessons', icon: 'book' },
  { key: 'admin/grammar', label: 'Grammar', icon: 'layers' },
  { key: 'admin/dialogues', label: 'Dialogues', icon: 'message' },
  { key: 'admin/voice', label: 'Human Voice', icon: 'mic' },
  { key: 'admin/audio', label: 'Audio', icon: 'volume' },
  { key: 'admin/branding', label: 'Branding & Access', icon: 'sparkles' },
  { key: 'admin/activity', label: 'Activity & Backup', icon: 'shield' }
];

export async function renderAdmin(view, parts = []) {
  const section = parts[1] || 'overview';
  const isActive = (tb) => tb.key === `admin${section === 'overview' ? '' : '/' + section}`;
  view.innerHTML = `
  <div class="admin-layout">
    <aside class="admin-nav" aria-label="Admin sections">
      <div class="admin-nav-title">Super admin</div>
      ${TABS.map(
        (tb) => `<a class="admin-nav-item ${isActive(tb) ? 'active' : ''}" href="#/${tb.key}">
          <span class="an-icon">${icon(tb.icon)}</span><span>${esc(tb.label)}</span>
        </a>`
      ).join('')}
    </aside>
    <div class="admin-main" id="admin-body">${loadingBlock()}</div>
  </div>`;
  const body = document.getElementById('admin-body');

  if (section === 'overview') return overview(body);
  if (section === 'users') return users(body);
  if (section === 'users' && parts[2]) return users(body);
  if (section === 'lessons') return lessons(body);
  if (section === 'grammar') return grammarAdmin(body);
  if (section === 'dialogues') return dialoguesAdmin(body);
  if (section === 'voice') return voiceAdmin(body);
  if (section === 'audio') return audioAdmin(body);
  if (section === 'branding') return brandingAdmin(body);
  if (section === 'activity') return activityAdmin(body);
  body.innerHTML = `<div class="card"><div class="empty">Section not found.</div></div>`;
}

async function overview(body) {
  let s;
  try {
    s = await api('/api/admin/stats');
  } catch (err) {
    body.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, 'en', state.user?.email)}</div></div>`;
    return;
  }
  const max = Math.max(...(s.signups || []).map((x) => x.users), 1);
  body.innerHTML = `
  <div class="grid cols-4">
    <div class="stat"><div class="label">Registered users</div><div class="value">${s.users}</div><div class="note">${s.active} active · ${s.paid} paid</div></div>
    <div class="stat"><div class="label">Course days</div><div class="value">${s.lessons}</div><div class="note">${s.completions} completions</div></div>
    <div class="stat"><div class="label">Phrase bank</div><div class="value">${s.translations.ur + s.translations.sk}</div><div class="note">${s.translations.ur} Urdu · ${s.translations.sk} Saraiki</div></div>
    <div class="stat"><div class="label">Saved results</div><div class="value">${s.results}</div><div class="note">${s.customCourses} user scripts</div></div>
  </div>

  <div class="grid cols-2 mt-3">
    <div class="card">
      <div class="card-head"><div><h2>New users, last 14 days</h2><p>Registration trend</p></div></div>
      <div class="flex" style="align-items:flex-end;gap:6px;height:120px">
        ${(s.signups || [])
          .map((d) => `<div style="flex:1;text-align:center" title="${d.date}: ${d.users}">
            <div style="height:${Math.max(4, (d.users / max) * 96)}px;border-radius:6px 6px 3px 3px;background:linear-gradient(180deg,var(--accent),var(--primary-2));opacity:${d.users ? 1 : 0.22}"></div>
            <div style="font-size:0.5rem;color:var(--dim);margin-top:4px">${esc(d.date.slice(8))}</div>
          </div>`)
          .join('')}
      </div>
    </div>
    <div class="card">
      <div class="card-head"><div><h2>Content inventory</h2><p>Everything is stored in SQLite</p></div></div>
      <div class="list">
        <div class="list-row"><span class="grow"><span class="title">Grammar topics</span></span><b>${s.grammar}</b></div>
        <div class="list-row"><span class="grow"><span class="title">Dialogues</span></span><b>${s.dialogues}</b></div>
        <div class="list-row"><span class="grow"><span class="title">Uploaded audio</span></span><b>${s.audio}</b></div>
        <div class="list-row"><span class="grow"><span class="title">Human voice recordings</span><span class="sub">${s.voicePublished || 0} published of ${s.voiceTargets || 0} learner lines</span></span><b>${s.voiceClips || 0}</b></div>
        <div class="list-row"><span class="grow"><span class="title">User-generated courses</span></span><b>${s.customCourses}</b></div>
      </div>
    </div>
  </div>

  <div class="card mt-3">
    <div class="card-head"><div><h2>Most completed days</h2><p>Where learners spend their time</p></div></div>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>Day</th><th>Completions</th></tr></thead><tbody>
      ${(s.topLessons || []).length
        ? (s.topLessons || []).map((t) => `<tr><td>Day ${esc(t.item_id)}</td><td>${t.n}</td></tr>`).join('')
        : `<tr><td colspan="2" class="muted">No completions yet.</td></tr>`}
    </tbody></table></div>
  </div>

  <div class="grid cols-3 mt-3">
    <a class="quick" href="#/admin/users"><span class="qi">${icon('users')}</span><b>Manage users</b><span>Activate, block, grant paid access and set expiry.</span></a>
    <a class="quick" href="#/admin/lessons"><span class="qi">${icon('book')}</span><b>Edit lessons</b><span>Change sentences, titles and rebuild quizzes.</span></a>
    <a class="quick" href="#/admin/branding"><span class="qi">${icon('sparkles')}</span><b>Branding</b><span>Logo, colours and which features are paid.</span></a>
  </div>`;
}

// ------------------------------------------------------------------ users
async function users(body) {
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><div><h2>Users and access</h2><p>Status, tier and expiry are enforced by the server.</p></div>
      <div class="flex gap-1"><input class="input" id="user-search" placeholder="Search name or email" style="min-width:220px" /><button class="btn sm" id="user-refresh">Refresh</button></div></div>
    <div id="users-table">${loadingBlock()}</div>
  </div>`;

  async function load() {
    const box = document.getElementById('users-table');
    try {
      const data = await api('/api/admin/users');
      box.innerHTML = `<div class="table-wrap"><table class="tbl">
        <thead><tr><th>User</th><th>Status</th><th>Access</th><th>Expiry</th><th>Lessons</th><th>Joined</th><th></th></tr></thead>
        <tbody>${data.users
          .map(
            (u) => `<tr data-row="${u.id}">
            <td><div class="flex" style="gap:10px;align-items:center">${avatar(u)}<div><div style="font-weight:600">${esc(u.name)}${u.role === 'admin' ? ' <span class="badge gold">admin</span>' : ''}</div><div class="small dim">${esc(u.email)}</div></div></div></td>
            <td><span class="badge ${u.status === 'active' ? 'success' : u.status === 'blocked' ? 'danger' : 'soft'}">${esc(u.status)}</span></td>
            <td><span class="badge ${u.effectiveTier === 'paid' ? 'gold' : 'soft'}">${esc(u.tier)}</span></td>
            <td>${u.accessExpires ? esc(fmtDate(u.accessExpires)) : '—'}</td>
            <td>${u.lessonsDone}</td>
            <td>${esc(fmtDate(u.createdAt))}</td>
            <td><div class="flex" style="gap:4px"><button class="btn sm ghost" data-detail="${u.id}">Details</button><button class="btn sm" data-edit="${u.id}">Edit</button></div></td>
          </tr>`
          )
          .join('')}</tbody></table></div>`;
      box.querySelectorAll('[data-edit]').forEach((btn) =>
        btn.addEventListener('click', () => {
          const user = data.users.find((u) => String(u.id) === btn.dataset.edit);
          editUser(user, load);
        })
      );
      box.querySelectorAll('[data-detail]').forEach((btn) => btn.addEventListener('click', () => userDetail(btn.dataset.detail)));
      const search = document.getElementById('user-search');
      if (search) {
        search.oninput = () => {
          const q = search.value.toLowerCase();
          box.querySelectorAll('tbody tr').forEach((tr) => {
            tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
          });
        };
      }
    } catch (err) {
      box.innerHTML = `<div class="empty">${errorHtml(err, 'en', state.user?.email)}</div>`;
    }
  }
  document.getElementById('user-refresh')?.addEventListener('click', load);
  load();
}

function editUser(user, done) {
  if (!user) return;
  const expiry = user.accessExpires ? new Date(user.accessExpires).toISOString().slice(0, 10) : '';
  openModal(
    `<h3>${esc(user.name)}</h3><p class="sub">${esc(user.email)} · joined ${esc(fmtDate(user.createdAt))}</p>
    <div class="field"><label>Status</label><select class="select" id="u-status">
      ${['active', 'inactive', 'blocked'].map((s) => `<option value="${s}" ${user.status === s ? 'selected' : ''}>${s}</option>`).join('')}
    </select><span class="field-hint">Blocked and inactive users cannot use the app or sign in.</span></div>
    <div class="field"><label>Access tier</label><select class="select" id="u-tier">
      ${['free', 'paid'].map((s) => `<option value="${s}" ${user.tier === s ? 'selected' : ''}>${s}</option>`).join('')}
    </select><span class="field-hint">Paid features are controlled under Branding &amp; Access.</span></div>
    <div class="field"><label>Access expiry</label><input class="input" type="date" id="u-expiry" value="${esc(expiry)}" /><span class="field-hint">Leave empty for no expiry. After this date the account falls back to free access automatically.</span></div>
    <div class="modal-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="save-user">Save access</button></div>`,
    {
      onMount: (modal, close) => {
        modal.querySelector('#save-user').addEventListener('click', async () => {
          const payload = {
            status: modal.querySelector('#u-status').value,
            tier: modal.querySelector('#u-tier').value,
            accessExpires: modal.querySelector('#u-expiry').value || null
          };
          try {
            await api(`/api/admin/users/${user.id}`, { method: 'PATCH', body: payload });
            toast('User access updated', 'success');
            close();
            done();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        });
      }
    }
  );
}

async function userDetail(id) {
  try {
    const data = await api(`/api/admin/users/${id}`);
    openModal(
      `<h3>${esc(data.user.name)}</h3><p class="sub">${esc(data.user.email)}</p>
      <div class="grid cols-2" style="gap:10px">
        <div class="stat"><div class="label">Lessons done</div><div class="value" style="font-size:1.375rem">${data.stats.lessonsCompleted}</div></div>
        <div class="stat"><div class="label">Streak</div><div class="value" style="font-size:1.375rem">${data.stats.streak}</div></div>
        <div class="stat"><div class="label">Minutes</div><div class="value" style="font-size:1.375rem">${data.stats.minutes}</div></div>
        <div class="stat"><div class="label">Avg score</div><div class="value" style="font-size:1.375rem">${data.stats.tests.average}%</div></div>
      </div>
      <hr class="divider" />
      <div class="label" style="font-size:0.6875rem;color:var(--dim);letter-spacing:.1em">RECENT ACTIVITY</div>
      <div class="list" style="max-height:260px;overflow:auto">
        ${(data.activity || []).length
          ? data.activity
              .map((a) => `<div class="list-row"><span class="grow"><span class="title">${esc(a.type.replace(/_/g, ' '))}</span><span class="sub">${esc(a.detail || '')}</span></span><span class="small dim">${esc(fmtDateTime(a.created_at))}</span></div>`)
              .join('')
          : '<div class="empty">No activity.</div>'}
      </div>
      <div class="modal-actions"><button class="btn ghost" data-close>Close</button></div>`
    );
  } catch (err) {
    toast(errorText(err, 'en'), 'error');
  }
}

// ------------------------------------------------------------------ lessons
async function lessons(body) {
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><div><h2>Course lessons</h2><p>Every day lives in the database. Edits apply to learners immediately.</p></div>
      <button class="btn primary" id="new-lesson">${icon('plus')} Add lesson</button></div>
    <div id="lesson-list">${loadingBlock()}</div>
  </div>`;

  async function load() {
    const box = document.getElementById('lesson-list');
    try {
      const data = await api('/api/admin/lessons');
      box.innerHTML = `<div class="table-wrap"><table class="tbl">
        <thead><tr><th>Day</th><th>Title</th><th>Level</th><th>Kind</th><th>Sentences</th><th>Quiz</th><th></th></tr></thead>
        <tbody>${data.lessons
          .map(
            (d) => `<tr>
            <td><b>${d.day}</b></td>
            <td>${esc(localized(d.title))}</td>
            <td><span class="badge soft">${esc(d.level)}</span></td>
            <td>${esc(d.kind)}</td>
            <td>${(d.sentences || []).length}</td>
            <td>${(d.quiz || []).length}</td>
            <td><div class="flex" style="gap:4px">
              <button class="btn sm ghost" data-l-edit="${d.day}">Edit</button>
              <button class="btn sm ghost" data-l-quiz="${d.day}" title="Rebuild quiz from sentences">Quiz</button>
              <button class="btn sm ghost" data-l-del="${d.day}" title="Delete">${icon('trash')}</button>
            </div></td>
          </tr>`
          )
          .join('')}</tbody></table></div>`;
      box.querySelectorAll('[data-l-edit]').forEach((btn) => {
        const day = data.lessons.find((d) => String(d.day) === btn.dataset.lEdit);
        btn.addEventListener('click', () => lessonForm(day, load));
      });
      box.querySelectorAll('[data-l-quiz]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          try {
            await api(`/api/admin/lessons/${btn.dataset.lQuiz}/quiz`, { method: 'POST' });
            toast('Quiz rebuilt from the sentences', 'success');
            load();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        })
      );
      box.querySelectorAll('[data-l-del]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog(`Delete day ${btn.dataset.lDel}? Later days are renumbered.`, { confirmLabel: 'Delete day' });
          if (!ok) return;
          try {
            await api(`/api/admin/lessons/${btn.dataset.lDel}`, { method: 'DELETE' });
            toast('Day deleted', 'success');
            load();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        })
      );
    } catch (err) {
      box.innerHTML = `<div class="empty">${errorHtml(err, 'en', state.user?.email)}</div>`;
    }
  }
  document.getElementById('new-lesson')?.addEventListener('click', () => lessonForm(null, load));
  load();
}

function sentenceEditor(rows = []) {
  return `<div id="sentence-rows">
    ${(rows.length ? rows : [{ en: '', ur: '', sk: '' }])
      .map(
        (s, i) => `<div class="sentence-row" data-i="${i}" style="border:1px solid var(--line);border-radius:12px;padding:10px;margin-bottom:8px">
        <div class="field" style="margin-bottom:6px"><input class="input" data-f="en" placeholder="English" value="${esc(s.en || '')}" /></div>
        <div class="field" style="margin-bottom:6px"><input class="input textarea ur" style="min-height:0;padding:8px 10px" data-f="ur" placeholder="اردو" value="${esc(s.ur || '')}" /></div>
        <div class="field" style="margin-bottom:0"><input class="input textarea ur" style="min-height:0;padding:8px 10px" data-f="sk" placeholder="سرائیکی" value="${esc(s.sk || '')}" /></div>
      </div>`
      )
      .join('')}
  </div>
  <button class="btn sm ghost" type="button" id="add-sentence">${icon('plus')} Add sentence</button>`;
}

function wireSentenceEditor(modal) {
  modal.querySelector('#add-sentence')?.addEventListener('click', () => {
    const wrap = modal.querySelector('#sentence-rows');
    const div = document.createElement('div');
    div.className = 'sentence-row';
    div.style.cssText = 'border:1px solid var(--line);border-radius:12px;padding:10px;margin-bottom:8px';
    div.innerHTML = `<div class="field" style="margin-bottom:6px"><input class="input" data-f="en" placeholder="English" /></div>
      <div class="field" style="margin-bottom:6px"><input class="input" data-f="ur" placeholder="اردو" dir="rtl" /></div>
      <div class="field" style="margin-bottom:0"><input class="input" data-f="sk" placeholder="سرائیکی" dir="rtl" /></div>`;
    wrap.appendChild(div);
  });
}

function collectSentences(modal) {
  return [...modal.querySelectorAll('.sentence-row')]
    .map((row) => ({
      en: row.querySelector('[data-f="en"]').value.trim(),
      ur: row.querySelector('[data-f="ur"]').value.trim(),
      sk: row.querySelector('[data-f="sk"]').value.trim()
    }))
    .filter((s) => s.en);
}

function lessonForm(day, done) {
  const isNew = !day;
  openModal(
    `<h3>${isNew ? 'Add a lesson' : `Edit day ${day.day}`}</h3><p class="sub">${isNew ? 'It will be added as the last day of the course.' : 'Changes are saved to the database immediately.'}</p>
    <div class="form-grid">
      <div class="field"><label>Level</label><select class="select" id="l-level">
        ${(state.boot?.levels || []).map((l) => `<option value="${esc(l.key)}" ${day?.level === l.key ? 'selected' : ''}>${esc(pick(l.label))}</option>`).join('')}
      </select></div>
      <div class="field"><label>Minutes</label><input class="input" type="number" id="l-min" min="3" max="60" value="${day?.minutes || 10}" /></div>
      <div class="field"><label>Title (English)</label><input class="input" id="l-t-en" value="${esc(day?.title?.en || '')}" /></div>
      <div class="field"><label>Title (Urdu)</label><input class="input" id="l-t-ur" dir="rtl" value="${esc(day?.title?.ur || '')}" /></div>
      <div class="field"><label>Title (Saraiki)</label><input class="input" id="l-t-sk" dir="rtl" value="${esc(day?.title?.sk || '')}" /></div>
      <div class="field"><label>Objective (English)</label><input class="input" id="l-o-en" value="${esc(day?.objective?.en || '')}" /></div>
      <div class="field"><label>Objective (Urdu)</label><input class="input" id="l-o-ur" dir="rtl" value="${esc(day?.objective?.ur || '')}" /></div>
      <div class="field"><label>Objective (Saraiki)</label><input class="input" id="l-o-sk" dir="rtl" value="${esc(day?.objective?.sk || '')}" /></div>
    </div>
    <div class="field"><label>Sentences</label>${sentenceEditor(day?.sentences || [])}</div>
    <div class="modal-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="save-lesson">${isNew ? 'Create lesson' : 'Save lesson'}</button></div>`,
    {
      onMount: (modal, close) => {
        wireSentenceEditor(modal);
        modal.querySelector('#save-lesson').addEventListener('click', async () => {
          const sentences = collectSentences(modal);
          if (!sentences.length) return toast('Add at least one sentence with English text.', 'error');
          const payload = {
            level: modal.querySelector('#l-level').value,
            minutes: Number(modal.querySelector('#l-min').value) || 10,
            title: {
              en: modal.querySelector('#l-t-en').value.trim(),
              ur: modal.querySelector('#l-t-ur').value.trim(),
              sk: modal.querySelector('#l-t-sk').value.trim()
            },
            objective: {
              en: modal.querySelector('#l-o-en').value.trim(),
              ur: modal.querySelector('#l-o-ur').value.trim(),
              sk: modal.querySelector('#l-o-sk').value.trim()
            },
            sentences
          };
          try {
            if (isNew) {
              const res = await api('/api/admin/lessons', { method: 'POST', body: payload });
              await api(`/api/admin/lessons/${res.lesson.day}/quiz`, { method: 'POST' });
            } else {
              await api(`/api/admin/lessons/${day.day}`, { method: 'PATCH', body: payload });
            }
            toast('Lesson saved', 'success');
            close();
            done();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        });
      }
    }
  );
}

// ------------------------------------------------------------------ grammar
async function grammarAdmin(body) {
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><div><h2>Grammar content</h2><p>Add, edit or delete topics. Each topic supports sections, examples and a quiz.</p></div>
      <button class="btn primary" id="new-grammar">${icon('plus')} New topic</button></div>
    <div id="grammar-list">${loadingBlock()}</div>
  </div>`;

  async function load() {
    const box = document.getElementById('grammar-list');
    try {
      const data = await api('/api/admin/grammar');
      box.innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr><th>Topic</th><th>Slug</th><th>Level</th><th>Examples</th><th>Quiz</th><th></th></tr></thead><tbody>
        ${data.topics
          .map(
            (t) => `<tr><td><b>${esc(t.title.en)}</b><div class="small dim">${esc(t.title.ur || '')}</div></td>
            <td class="small dim">${esc(t.slug)}</td><td><span class="badge soft">${esc(t.level)}</span></td>
            <td>${(t.sections || []).reduce((n, s) => n + (s.examples || []).length, 0)}</td>
            <td>${(t.quiz || []).length}</td>
            <td><div class="flex" style="gap:4px"><button class="btn sm ghost" data-g-edit="${esc(t.slug)}">Edit</button><button class="btn sm ghost" data-g-del="${esc(t.slug)}">${icon('trash')}</button></div></td></tr>`
          )
          .join('')}
      </tbody></table></div>`;
      box.querySelectorAll('[data-g-edit]').forEach((btn) => {
        const topic = data.topics.find((t) => t.slug === btn.dataset.gEdit);
        btn.addEventListener('click', () => grammarForm(topic, load));
      });
      box.querySelectorAll('[data-g-del]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog('Delete this grammar topic?', { confirmLabel: 'Delete' });
          if (!ok) return;
          try {
            await api(`/api/admin/grammar/${btn.dataset.gDel}`, { method: 'DELETE' });
            toast('Topic deleted', 'success');
            load();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        })
      );
    } catch (err) {
      box.innerHTML = `<div class="empty">${errorHtml(err, 'en', state.user?.email)}</div>`;
    }
  }
  document.getElementById('new-grammar')?.addEventListener('click', () => grammarForm(null, load));
  load();
}

function grammarForm(topic, done) {
  const isNew = !topic;
  openModal(
    `<h3>${isNew ? 'New grammar topic' : 'Edit grammar topic'}</h3><p class="sub">Sections and quiz use a simple JSON structure.</p>
    <div class="field"><label>Slug (URL id)</label><input class="input" id="g-slug" value="${esc(topic?.slug || '')}" placeholder="e.g. present-perfect" ${isNew ? '' : 'disabled'} /></div>
    <div class="form-grid">
      <div class="field"><label>Title (English)</label><input class="input" id="g-t-en" value="${esc(topic?.title?.en || '')}" /></div>
      <div class="field"><label>Title (Urdu)</label><input class="input" id="g-t-ur" dir="rtl" value="${esc(topic?.title?.ur || '')}" /></div>
      <div class="field"><label>Title (Saraiki)</label><input class="input" id="g-t-sk" dir="rtl" value="${esc(topic?.title?.sk || '')}" /></div>
      <div class="field"><label>Level</label><select class="select" id="g-level">
        ${(state.boot?.levels || []).map((l) => `<option value="${esc(l.key)}" ${topic?.level === l.key ? 'selected' : ''}>${esc(pick(l.label))}</option>`).join('')}
      </select></div>
    </div>
    <div class="field"><label>Summary (English)</label><input class="input" id="g-s-en" value="${esc(topic?.summary?.en || '')}" /></div>
    <div class="field"><label>Sections JSON</label><textarea class="textarea" id="g-sections" rows="7" style="font-family:monospace;font-size:0.71875rem">${esc(JSON.stringify(topic?.sections || [], null, 2))}</textarea>
      <span class="field-hint">Shape: [{ "heading": {"en","ur","sk"}, "body": {...}, "examples": [{"en","ur","sk"}] }]</span></div>
    <div class="field"><label>Quiz JSON</label><textarea class="textarea" id="g-quiz" rows="6" style="font-family:monospace;font-size:0.71875rem">${esc(JSON.stringify(topic?.quiz || [], null, 2))}</textarea>
      <span class="field-hint">Shape: [{ "q": {"en","ur","sk"}, "options": ["..."], "answer": 1 }]</span></div>
    <div class="modal-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="save-grammar">Save topic</button></div>`,
    {
      onMount: (modal, close) => {
        modal.querySelector('#save-grammar').addEventListener('click', async () => {
          let sections;
          let quiz;
          try {
            sections = JSON.parse(modal.querySelector('#g-sections').value || '[]');
            quiz = JSON.parse(modal.querySelector('#g-quiz').value || '[]');
          } catch {
            return toast('The JSON is not valid. Check commas and quotes.', 'error');
          }
          const payload = {
            slug: modal.querySelector('#g-slug').value.trim(),
            level: modal.querySelector('#g-level').value,
            title: {
              en: modal.querySelector('#g-t-en').value.trim() || 'Untitled',
              ur: modal.querySelector('#g-t-ur').value.trim(),
              sk: modal.querySelector('#g-t-sk').value.trim()
            },
            summary: { en: modal.querySelector('#g-s-en').value.trim(), ur: '', sk: '' },
            sections,
            quiz
          };
          try {
            if (isNew) await api('/api/admin/grammar', { method: 'POST', body: payload });
            else await api(`/api/admin/grammar/${topic.slug}`, { method: 'PATCH', body: payload });
            toast('Grammar topic saved', 'success');
            close();
            done();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        });
      }
    }
  );
}

// ------------------------------------------------------------------ dialogues
async function dialoguesAdmin(body) {
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><div><h2>Dialogues</h2><p>Used in conversation practice and as style examples.</p></div>
      <button class="btn primary" id="new-dialogue">${icon('plus')} New dialogue</button></div>
    <div id="dialogue-list">${loadingBlock()}</div>
  </div>`;

  async function load() {
    const box = document.getElementById('dialogue-list');
    try {
      const data = await api('/api/admin/dialogues');
      box.innerHTML = `<div class="table-wrap"><table class="tbl"><thead><tr><th>Title</th><th>Context</th><th>Lines</th><th></th></tr></thead><tbody>
        ${data.dialogues
          .map(
            (d) => `<tr><td><b>${esc(d.title.en)}</b></td><td><span class="badge soft">${esc(d.context)}</span></td><td>${(d.lines || []).length}</td>
            <td><div class="flex" style="gap:4px"><button class="btn sm ghost" data-d-edit="${esc(d.id)}">Edit</button><button class="btn sm ghost" data-d-del="${esc(d.id)}">${icon('trash')}</button></div></td></tr>`
          )
          .join('')}
      </tbody></table></div>`;
      box.querySelectorAll('[data-d-edit]').forEach((btn) => {
        const dlg = data.dialogues.find((d) => d.id === btn.dataset.dEdit);
        btn.addEventListener('click', () => dialogueForm(dlg, load));
      });
      box.querySelectorAll('[data-d-del]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog('Delete this dialogue?', { confirmLabel: 'Delete' });
          if (!ok) return;
          try {
            await api(`/api/admin/dialogues/${btn.dataset.dDel}`, { method: 'DELETE' });
            toast('Dialogue deleted', 'success');
            load();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        })
      );
    } catch (err) {
      box.innerHTML = `<div class="empty">${errorHtml(err, 'en', state.user?.email)}</div>`;
    }
  }
  document.getElementById('new-dialogue')?.addEventListener('click', () => dialogueForm(null, load));
  load();
}

function dialogueForm(dlg, done) {
  const isNew = !dlg;
  openModal(
    `<h3>${isNew ? 'New dialogue' : 'Edit dialogue'}</h3>
    <div class="form-grid">
      <div class="field"><label>Title (English)</label><input class="input" id="d-t-en" value="${esc(dlg?.title?.en || '')}" /></div>
      <div class="field"><label>Context</label><select class="select" id="d-context">
        ${(state.boot?.contexts || []).map((c) => `<option value="${esc(c.key)}" ${dlg?.context === c.key ? 'selected' : ''}>${esc(c.label.en)}</option>`).join('')}
      </select></div>
    </div>
    <div class="field"><label>Lines JSON</label>
      <textarea class="textarea" id="d-lines" rows="9" style="font-family:monospace;font-size:0.71875rem">${esc(JSON.stringify(dlg?.lines || [{ who: 'A', en: '', ur: '', sk: '' }], null, 2))}</textarea>
      <span class="field-hint">Shape: [{ "who": "A", "en": "...", "ur": "...", "sk": "..." }]</span></div>
    <div class="modal-actions"><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="save-dialogue">Save</button></div>`,
    {
      onMount: (modal, close) => {
        modal.querySelector('#save-dialogue').addEventListener('click', async () => {
          let lines;
          try {
            lines = JSON.parse(modal.querySelector('#d-lines').value || '[]');
          } catch {
            return toast('The lines JSON is not valid.', 'error');
          }
          if (!Array.isArray(lines) || !lines.length) return toast('Add at least one line.', 'error');
          const payload = {
            id: dlg?.id,
            context: modal.querySelector('#d-context').value,
            title: {
              en: modal.querySelector('#d-t-en').value.trim() || 'Dialogue',
              ur: dlg?.title?.ur || '',
              sk: dlg?.title?.sk || ''
            },
            lines: lines.map((l) => ({ who: l.who === 'B' ? 'B' : 'A', en: l.en || '', ur: l.ur || '', sk: l.sk || '' }))
          };
          try {
            if (isNew) await api('/api/admin/dialogues', { method: 'POST', body: payload });
            else await api(`/api/admin/dialogues/${dlg.id}`, { method: 'PATCH', body: payload });
            toast('Dialogue saved', 'success');
            close();
            done();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        });
      }
    }
  );
}

// ------------------------------------------------------------------ audio
async function audioAdmin(body) {
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><div><h2>Audio library</h2><p>Upload a recorded voice (mp3, wav, ogg, m4a) up to 3 MB. Stored in the database, served free from this app.</p></div></div>
    <div class="form-grid">
      <div class="field"><label>Audio name</label><input class="input" id="a-name" placeholder="e.g. Greeting model" /></div>
      <div class="field"><label>File</label><input class="input" type="file" id="a-file" accept="audio/*" /></div>
    </div>
    <button class="btn primary" id="upload-audio">${icon('upload')} Upload audio</button>
    <div class="note mt-2">Recording audio for every sentence requires a human voice or a TTS service. This app uses free browser voices, so uploading files is optional for the owner.</div>
    <div id="audio-list" class="mt-3">${loadingBlock()}</div>
  </div>`;

  async function load() {
    const box = document.getElementById('audio-list');
    try {
      const data = await api('/api/admin/audio');
      box.innerHTML = data.audio.length
        ? `<div class="list">${data.audio
            .map(
              (a) => `<div class="list-row">
              <span class="icon-badge">${icon('volume')}</span>
              <span class="grow"><span class="title">${esc(a.name)}</span><span class="sub">${esc(a.mime)} · ${(a.bytes / 1024).toFixed(0)} KB · ${esc(fmtDate(a.created_at))}</span></span>
              <audio controls src="/api/audio/${a.id}" style="height:34px;max-width:240px"></audio>
              <button class="btn sm ghost" data-a-del="${a.id}">${icon('trash')}</button>
            </div>`
            )
            .join('')}</div>`
        : `<div class="empty">No audio uploaded yet.</div>`;
      box.querySelectorAll('[data-a-del]').forEach((btn) =>
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog('Delete this audio file?', { confirmLabel: 'Delete' });
          if (!ok) return;
          try {
            await api(`/api/admin/audio/${btn.dataset.aDel}`, { method: 'DELETE' });
            toast('Audio deleted', 'success');
            load();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
          }
        })
      );
    } catch (err) {
      box.innerHTML = `<div class="empty">${errorHtml(err, 'en', state.user?.email)}</div>`;
    }
  }

  document.getElementById('upload-audio')?.addEventListener('click', () => {
    const file = document.getElementById('a-file').files?.[0];
    const name = document.getElementById('a-name').value.trim() || file?.name || 'audio';
    if (!file) return toast('Choose an audio file first.', 'error');
    if (file.size > 3 * 1024 * 1024) return toast('File is bigger than 3 MB.', 'error');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api('/api/admin/audio', { method: 'POST', body: { name, dataUrl: reader.result } });
        toast('Audio uploaded', 'success');
        document.getElementById('a-name').value = '';
        document.getElementById('a-file').value = '';
        load();
      } catch (err) {
        toast(errorText(err, 'en'), 'error');
      }
    };
    reader.readAsDataURL(file);
  });

  load();
}

// ------------------------------------------------------------------ human voice studio
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

async function voiceAdmin(body) {
  body.innerHTML = `
  <div class="card">
    <div class="card-head">
      <div><h2>Human male voice studio</h2><p>Attach a real recording to one sentence, one dialogue line, or a complete dialogue.</p></div>
      <span class="badge soft" id="v-stat">Loading…</span>
    </div>
    <div class="note info">Upload only recordings you have the speaker's permission to use. The app never falls back to a synthetic voice: a line without a recording is shown to learners as “Human audio not available yet”, and they read and record it themselves.</div>
    <div class="form-grid mt-2">
      <div class="field"><label for="v-filter">Show</label>
        <select class="select" id="v-filter">
          <option value="missing">Missing recordings</option>
          <option value="all">All lines</option>
          <option value="recorded">Recorded</option>
          <option value="draft">Draft (not published)</option>
        </select>
      </div>
      <div class="field"><label for="v-group">Lesson / section</label>
        <select class="select" id="v-group"><option value="">All sections</option></select>
      </div>
      <div class="field"><label for="v-search">Search sentence</label>
        <input class="input" id="v-search" placeholder="Words from the English line" />
      </div>
    </div>
    <div id="v-summary" class="chip-row mt-1"></div>
    <div id="v-list" class="mt-2">${loadingBlock()}</div>
    <div class="btn-row mt-2"><button class="btn ghost" id="v-more" style="display:none">Show more</button></div>
  </div>`;

  const PAGE = 40;
  let targets = [];
  let shown = PAGE;

  const filterEl = document.getElementById('v-filter');
  const groupEl = document.getElementById('v-group');
  const searchEl = document.getElementById('v-search');
  const listEl = document.getElementById('v-list');
  const moreEl = document.getElementById('v-more');

  function filtered() {
    const mode = filterEl.value;
    const group = groupEl.value;
    const q = searchEl.value.trim().toLowerCase();
    return targets.filter((t) => {
      if (group && t.groupLabel !== group) return false;
      if (q && !t.text.toLowerCase().includes(q)) return false;
      if (mode === 'missing' && t.clip) return false;
      if (mode === 'recorded' && (!t.clip || !t.clip.published)) return false;
      if (mode === 'draft' && (!t.clip || t.clip.published)) return false;
      return true;
    });
  }

  function paintSummary(list) {
    const summary = document.getElementById('v-summary');
    const recorded = targets.filter((t) => t.clip).length;
    summary.innerHTML = `
      <span class="badge success">${recorded} recorded</span>
      <span class="badge soft">${targets.length - recorded} missing</span>
      <span class="badge soft">${list.length} shown by this filter</span>`;
    const stat = document.getElementById('v-stat');
    if (stat) stat.textContent = `${recorded} / ${targets.length} lines`;
  }

  function paintList() {
    const list = filtered();
    paintSummary(list);
    if (!list.length) {
      listEl.innerHTML = `<div class="empty">No lines match these filters.</div>`;
      moreEl.style.display = 'none';
      return;
    }
    listEl.innerHTML = list
      .slice(0, shown)
      .map((t) => {
        const clip = t.clip;
        const stateBadge = !clip
          ? '<span class="badge soft">Not recorded</span>'
          : clip.published
            ? '<span class="badge success">Published</span>'
            : '<span class="badge gold">Draft</span>';
        return `<div class="voice-admin">
          <div class="voice-admin-text">
            <div class="en">${esc(t.text)}</div>
            <div class="small dim">${esc(t.groupLabel)}${clip && clip.speaker ? ` · ${esc(clip.speaker)}` : ''}</div>
          </div>
          <div class="voice-admin-tools">
            ${clip ? `<audio controls preload="none" src="${esc(clip.url)}" style="height:34px;max-width:210px"></audio>` : ''}
            ${stateBadge}
            <button class="btn sm ${clip ? 'ghost' : 'primary'}" data-v-record="${esc(t.target)}">${icon('upload')} ${clip ? 'Replace' : 'Upload'}</button>
            ${clip ? `<button class="btn sm ghost" data-v-publish="${clip.id}">${clip.published ? 'Unpublish' : 'Publish'}</button>` : ''}
            ${clip ? `<button class="btn sm ghost" data-v-del="${clip.id}" title="Delete recording">${icon('trash')}</button>` : ''}
          </div>
        </div>`;
      })
      .join('');
    moreEl.style.display = list.length > shown ? '' : 'none';
    listEl.querySelectorAll('[data-v-record]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const target = targets.find((t) => t.target === btn.dataset.vRecord);
        if (target) voiceUploadForm(target, refresh);
      })
    );
    listEl.querySelectorAll('[data-v-publish]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const clip = targets.map((t) => t.clip).find((c) => c && String(c.id) === btn.dataset.vPublish);
        if (!clip) return;
        try {
          await api(`/api/admin/voice/${clip.id}`, { method: 'PATCH', body: { published: !clip.published } });
          toast(clip.published ? 'Recording hidden from learners' : 'Recording published', 'success');
          await refresh();
        } catch (err) {
          toast(errorText(err, 'en'), 'error');
        }
      })
    );
    listEl.querySelectorAll('[data-v-del]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog('Delete this human recording? Learners will see that human audio is not available for the line.', { confirmLabel: 'Delete recording' });
        if (!ok) return;
        try {
          await api(`/api/admin/voice/${btn.dataset.vDel}`, { method: 'DELETE' });
          toast('Recording deleted', 'success');
          await refresh();
        } catch (err) {
          toast(errorText(err, 'en'), 'error');
        }
      })
    );
  }

  async function refresh() {
    try {
      const data = await api('/api/admin/voice/targets');
      targets = data.targets || [];
      const groups = [...new Set(targets.map((t) => t.groupLabel))];
      const current = groupEl.value;
      groupEl.innerHTML = `<option value="">All sections</option>${groups
        .map((g) => `<option value="${esc(g)}" ${g === current ? 'selected' : ''}>${esc(g)}</option>`)
        .join('')}`;
      await voice.reloadManifest();
      paintList();
    } catch (err) {
      listEl.innerHTML = `<div class="empty">${errorHtml(err, 'en', state.user?.email)}</div>`;
    }
  }

  filterEl.addEventListener('change', () => {
    shown = PAGE;
    paintList();
  });
  groupEl.addEventListener('change', () => {
    shown = PAGE;
    paintList();
  });
  searchEl.addEventListener('input', () => {
    shown = PAGE;
    paintList();
  });
  moreEl.addEventListener('click', () => {
    shown += PAGE;
    paintList();
  });

  refresh();
}

function voiceUploadForm(target, done) {
  const existing = target.clip;
  const canRecord = speech.recordingSupported();
  let dispose = () => {};
  openModal(
    `<h3>${existing ? 'Replace human recording' : 'Add human recording'}</h3>
    <p class="sub">${esc(target.text)}</p>
    <div class="note">Record this exact line with a real male speaker in a quiet room. Natural rhythm, clear pronunciation, no music. You must have the speaker's permission to use the recording.</div>
    <div class="field mt-2"><label>Speaker label</label>
      <input class="input" id="v-speaker" maxlength="60" value="${esc(existing?.speaker || 'Male voice')}" placeholder="e.g. Ahmed — British English" />
      <span class="field-hint">Shown to learners next to the play button, so they know it is a real person.</span>
    </div>
    <div class="voice-source" role="tablist" aria-label="Recording source">
      <button type="button" class="voice-source-tab" data-source="record" ${canRecord ? '' : 'disabled'}>${icon('mic')} Record now</button>
      <button type="button" class="voice-source-tab" data-source="file">${icon('upload')} Upload a file</button>
    </div>

    <div id="v-record-panel" class="hidden">
      <div class="note info">Record this exact line here with the device microphone. Speak naturally 15–20 cm from the mic, one clean take. The take is stored as the human voice for this sentence.</div>
      <div class="voice-rec">
        <button type="button" class="btn primary" id="v-rec-toggle">${icon('mic')} Start recording</button>
        <span class="voice-rec-timer" id="v-rec-timer">0:00</span>
        <span class="voice-rec-state" id="v-rec-state"></span>
      </div>
      <audio id="v-rec-preview" controls class="hidden" style="width:100%;height:38px;margin-top:10px"></audio>
      <div class="btn-row mt-1">
        <button type="button" class="btn sm ghost hidden" id="v-rec-again">${icon('repeat')} Record again</button>
        <button type="button" class="btn sm ghost hidden" id="v-rec-clear">Discard take</button>
      </div>
      ${canRecord ? '' : `<div class="field-hint">This browser cannot access a microphone. Use “Upload a file” instead.</div>`}
    </div>

    <div id="v-file-panel" class="hidden">
      <div class="field"><label>Recording file</label>
        <input class="input" type="file" id="v-file" accept="audio/*" />
        <span class="field-hint">mp3, wav, ogg, webm or m4a · up to 3 MB${existing ? ' · choose a file to replace the current recording' : ''}.</span>
      </div>
      <div class="field"><label>Preview before saving</label>
        <audio id="v-preview" controls class="hidden" style="width:100%;height:38px"></audio>
      </div>
    </div>

    ${existing ? `<div class="field"><label>Current recording</label>
      <audio controls preload="none" src="${esc(existing.url)}" style="width:100%;height:38px"></audio>
    </div>` : ''}
    <label class="checkbox"><input type="checkbox" id="v-published" ${existing && !existing.published ? '' : 'checked'} /> Publish to learners immediately</label>
    <div class="modal-actions">
      <button class="btn ghost" data-close>Cancel</button>
      <button class="btn primary" id="v-save" ${existing ? '' : 'disabled'}>${icon('upload')} ${existing || canRecord ? 'Save recording' : 'Upload recording'}</button>
    </div>`,
    {
      onClose: () => dispose(),
      onMount: (modal, close) => {
        const fileInput = modal.querySelector('#v-file');
        const preview = modal.querySelector('#v-preview');
        const saveBtn = modal.querySelector('#v-save');
        let file = null;

        fileInput.addEventListener('change', () => {
          file = fileInput.files?.[0] || null;
          if (!file) {
            preview.classList.add('hidden');
            if (!existing) saveBtn.disabled = true;
            return;
          }
          if (file.size > 3 * 1024 * 1024) {
            toast('That file is bigger than 3 MB.', 'error');
            fileInput.value = '';
            file = null;
            if (!existing) saveBtn.disabled = true;
            return;
          }
          preview.src = URL.createObjectURL(file);
          preview.classList.remove('hidden');
          saveBtn.disabled = false;
        });

        const tabs = [...modal.querySelectorAll('[data-source]')];
        const recordPanel = modal.querySelector('#v-record-panel');
        const filePanel = modal.querySelector('#v-file-panel');
        const recToggle = modal.querySelector('#v-rec-toggle');
        const recTimer = modal.querySelector('#v-rec-timer');
        const recState = modal.querySelector('#v-rec-state');
        const recPreview = modal.querySelector('#v-rec-preview');
        const recAgain = modal.querySelector('#v-rec-again');
        const recDiscard = modal.querySelector('#v-rec-clear');
        let recorded = null;
        let capture = null;
        let timerId = null;
        let startedAt = 0;

        const refreshSave = () => {
          saveBtn.disabled = !(recorded || file || existing);
        };
        const stopTimer = () => {
          if (timerId) clearInterval(timerId);
          timerId = null;
        };
        const clearTake = () => {
          if (recorded?.url) URL.revokeObjectURL(recorded.url);
          recorded = null;
          recPreview.removeAttribute('src');
          recPreview.classList.add('hidden');
          recAgain.classList.add('hidden');
          recDiscard.classList.add('hidden');
          recTimer.textContent = '0:00';
          recState.textContent = '';
          recToggle.classList.remove('rec');
          recToggle.innerHTML = `${icon('mic')} Start recording`;
          refreshSave();
        };

        const setMode = (next) => {
          if (next !== 'record' && capture) {
            stopCapture();
            clearTake();
          }
          tabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.source === next));
          recordPanel.classList.toggle('hidden', next !== 'record');
          filePanel.classList.toggle('hidden', next !== 'file');
        };
        tabs.forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.source)));
        setMode(canRecord ? 'record' : 'file');
        refreshSave();

        const stopCapture = () => {
          if (capture) {
            try {
              capture.cancel();
            } catch {
              /* ignore */
            }
            capture = null;
          }
          stopTimer();
        };

        async function startTake() {
          if (capture) return;
          recToggle.disabled = true;
          try {
            capture = await speech.startAudioCapture({ maxSeconds: 60 });
          } catch (err) {
            recToggle.disabled = false;
            toast(
              err?.name === 'NotAllowedError' || err?.name === 'SecurityError'
                ? 'Microphone permission was refused. Allow it in the browser, or upload a file instead.'
                : 'No microphone is available in this browser. Upload a file instead.',
              'error'
            );
            return;
          }
          clearTake();
          recToggle.disabled = false;
          recToggle.classList.add('rec');
          recToggle.innerHTML = `${icon('pause')} Stop and keep`;
          recState.textContent = 'Recording… speak the line naturally.';
          startedAt = Date.now();
          timerId = setInterval(() => {
            const seconds = (Date.now() - startedAt) / 1000;
            recTimer.textContent = `0:${String(Math.min(59, Math.floor(seconds))).padStart(2, '0')}`;
            if (seconds >= 60) finishTake();
          }, 200);
        }

        async function finishTake() {
          if (!capture) return;
          const current = capture;
          capture = null;
          stopTimer();
          recToggle.disabled = true;
          recToggle.classList.remove('rec');
          recToggle.innerHTML = `${icon('mic')} Record another take`;
          recState.textContent = 'Preparing the take…';
          try {
            const result = await current.stop();
            if (!result.blob.size) throw new Error('empty');
            recorded = result;
            recPreview.src = result.url;
            recPreview.classList.remove('hidden');
            recAgain.classList.remove('hidden');
            recDiscard.classList.remove('hidden');
            recState.textContent = `Recorded ${(result.durationMs / 1000).toFixed(1)}s · listen before saving.`;
            refreshSave();
          } catch {
            recState.textContent = '';
            toast('That take could not be captured. Try again.', 'error');
          } finally {
            recToggle.disabled = false;
          }
        }

        recToggle.addEventListener('click', () => {
          if (capture) finishTake();
          else startTake();
        });
        recAgain.addEventListener('click', () => {
          clearTake();
          startTake();
        });
        recDiscard.addEventListener('click', () => {
          clearTake();
          recState.textContent = 'Take discarded.';
        });

        dispose = () => {
          stopCapture();
          if (recorded?.url) URL.revokeObjectURL(recorded.url);
        };

        saveBtn.addEventListener('click', async () => {
          saveBtn.disabled = true;
          const payload = {
            speaker: modal.querySelector('#v-speaker').value.trim(),
            published: modal.querySelector('#v-published').checked
          };
          const source = recorded?.blob || file;
          if (source) {
            try {
              payload.dataUrl = await fileToDataUrl(source);
            } catch {
              toast('Could not read that recording.', 'error');
              saveBtn.disabled = false;
              return;
            }
          }
          try {
            if (existing) {
              await api(`/api/admin/voice/${existing.id}`, { method: 'PATCH', body: payload });
              toast(source ? 'Recording replaced' : 'Recording details saved', 'success');
            } else {
              await api('/api/admin/voice', {
                method: 'POST',
                body: { ...payload, target: target.target, label: target.text, kind: target.kind, lesson: target.lesson }
              });
              toast(recorded ? 'Human recording saved' : 'Human recording uploaded', 'success');
            }
            close();
            await done();
          } catch (err) {
            toast(errorText(err, 'en'), 'error');
            saveBtn.disabled = false;
          }
        });
      }
    }
  );
}

// ------------------------------------------------------------------ branding + access
async function brandingAdmin(body) {
  body.innerHTML = loadingBlock();
  let data;
  try {
    data = await api('/api/admin/settings');
  } catch (err) {
    body.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, 'en', state.user?.email)}</div></div>`;
    return;
  }
  const b = data.branding || {};
  const f = data.features || {};

  body.innerHTML = `
  <div class="grid cols-2" style="align-items:start">
    <div class="card">
      <div class="card-head"><div><h2>Branding</h2><p>Shown in the sidebar, auth screens and install prompt.</p></div></div>
      <div class="field"><label>App name</label><input class="input" id="b-name" value="${esc(b.appName || '')}" maxlength="40" /></div>
      <div class="field"><label>Urdu name</label><input class="input" id="b-name-ur" dir="rtl" value="${esc(b.appNameUrdu || '')}" maxlength="40" /></div>
      <div class="field"><label>Tagline</label><input class="input" id="b-tagline" value="${esc(b.tagline || '')}" maxlength="120" /></div>
      <div class="form-grid">
        <div class="field"><label>Primary colour</label><input class="input" type="color" id="b-primary" value="${esc(b.colors?.primary || '#1fb6b0')}" style="height:44px;padding:4px" /></div>
        <div class="field"><label>Accent colour</label><input class="input" type="color" id="b-accent" value="${esc(b.colors?.accent || '#4fd6c8')}" style="height:44px;padding:4px" /></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>Text colour</label>
          <div class="color-pair">
            <input type="color" id="b-text-swatch" value="${esc(b.colors?.text || '#eef8fb')}" aria-label="Text colour picker" />
            <input class="input" id="b-text" value="${esc(b.colors?.text || '')}" placeholder="#eef8fb" maxlength="7" spellcheck="false" />
          </div></div>
        <div class="field"><label>Background colour</label>
          <div class="color-pair">
            <input type="color" id="b-bg-swatch" value="${esc(b.colors?.bg || '#04070f')}" aria-label="Background colour picker" />
            <input class="input" id="b-bg" value="${esc(b.colors?.bg || '')}" placeholder="#04070f" maxlength="7" spellcheck="false" />
          </div></div>
      </div>
      <span class="field-hint">Pick a swatch or type a hex code — the two stay in sync. Leave a code empty to keep the theme's built-in colour.</span>
      <div class="field"><label>Logo</label>
        <div class="flex" style="gap:12px;align-items:center">
          <div class="brand-logo" style="width:56px;height:56px">${b.logo ? `<img src="${esc(b.logo)}" alt="logo" />` : icon('mic')}</div>
          <input type="file" class="input" id="b-logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" />
        </div>
        <span class="field-hint">PNG, JPG, WebP or SVG. Resized in the browser to keep the app light.</span></div>
      <div class="btn-row">
        <button class="btn primary" id="save-branding">${icon('check')} Save branding</button>
        <button class="btn ghost" id="reset-logo">Remove logo</button>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div><h2>Access control</h2><p>Free vs paid is enforced on the server for every request.</p></div></div>
      ${Object.keys(f)
        .map(
          (key) => `<div class="field"><label>${esc(key.replace(/_/g, ' '))}</label>
          <select class="select" data-feature="${esc(key)}">
            <option value="free" ${f[key] === 'free' ? 'selected' : ''}>Free for everyone</option>
            <option value="paid" ${f[key] === 'paid' ? 'selected' : ''}>Paid access only</option>
          </select></div>`
        )
        .join('')}
      <label class="checkbox"><input type="checkbox" id="reg-open" ${data.registrationOpen ? 'checked' : ''} /> Allow new registrations</label>
      <div class="btn-row mt-2"><button class="btn primary" id="save-access">${icon('shield')} Save access rules</button></div>
      <div class="note mt-2">No payment gateway is connected. You grant paid access manually in Users &amp; Access, with an optional expiry date.</div>
      <hr class="divider" />
      <div class="small muted">Manual grants are the only way to unlock paid features. There are no fake checkout screens.</div>
    </div>
  </div>`;

  let logoData = b.logo || '';

  // Swatch and hex code stay in step, so the saved colour always matches the shown code.
  const bindColorPair = (codeId, swatchId) => {
    const code = document.getElementById(codeId);
    const swatch = document.getElementById(swatchId);
    if (!code || !swatch) return;
    const isHex = (v) => /^#[0-9a-fA-F]{6}$/.test(v);
    swatch.addEventListener('input', () => {
      code.value = swatch.value;
    });
    code.addEventListener('input', () => {
      const v = code.value.trim();
      if (isHex(v)) swatch.value = v;
    });
    code.addEventListener('blur', () => {
      const v = code.value.trim();
      if (v && !isHex(v)) code.value = swatch.value;
    });
  };
  bindColorPair('b-text', 'b-text-swatch');
  bindColorPair('b-bg', 'b-bg-swatch');
  document.getElementById('b-logo')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      logoData = await resizeImage(file, 256);
      toast('Logo ready — press Save branding', 'success');
    } catch {
      toast('Could not read that image.', 'error');
    }
  });
  document.getElementById('reset-logo')?.addEventListener('click', () => {
    logoData = '';
    toast('Logo will be removed when you save', '');
  });

  document.getElementById('save-branding')?.addEventListener('click', async () => {
    const payload = {
      branding: {
        appName: document.getElementById('b-name').value.trim() || 'BOL CHAAL',
        appNameUrdu: document.getElementById('b-name-ur').value.trim() || 'بول چال',
        tagline: document.getElementById('b-tagline').value.trim(),
        colors: {
          primary: document.getElementById('b-primary').value,
          accent: document.getElementById('b-accent').value,
          text: document.getElementById('b-text').value.trim().toLowerCase(),
          bg: document.getElementById('b-bg').value.trim().toLowerCase(),
          surface: b.colors?.surface || '#072b2f'
        },
        logo: logoData
      }
    };
    try {
      await api('/api/admin/settings', { method: 'PATCH', body: payload });
      toast('Branding saved', 'success');
      await api('/api/bootstrap').then((boot) => {
        state.boot = boot;
      });
      const root = document.documentElement;
      root.style.setProperty('--primary', payload.branding.colors.primary);
      root.style.setProperty('--accent', payload.branding.colors.accent);
      applyBrandColors(payload.branding.colors);
      go('admin/branding');
    } catch (err) {
      toast(errorText(err, 'en'), 'error');
    }
  });

  document.getElementById('save-access')?.addEventListener('click', async () => {
    const features = {};
    document.querySelectorAll('[data-feature]').forEach((sel) => (features[sel.dataset.feature] = sel.value));
    try {
      await api('/api/admin/settings', {
        method: 'PATCH',
        body: { features, registrationOpen: document.getElementById('reg-open').checked }
      });
      toast('Access rules saved', 'success');
    } catch (err) {
      toast(errorText(err, 'en'), 'error');
    }
  });
}

// ------------------------------------------------------------------ activity + backup
async function activityAdmin(body) {
  body.innerHTML = loadingBlock();
  let data;
  try {
    data = await api('/api/admin/activity');
  } catch (err) {
    body.innerHTML = `<div class="card"><div class="empty">${errorHtml(err, 'en', state.user?.email)}</div></div>`;
    return;
  }
  body.innerHTML = `
  <div class="card">
    <div class="card-head"><div><h2>Data backup</h2><p>A JSON export of users (without passwords), content, settings and progress.</p></div>
      <a class="btn primary" href="/api/admin/export" download>${icon('download')} Download backup</a></div>
    <div class="note info">Passwords are hashed with Argon2id and are never included in exports. Keep the backup file somewhere safe.</div>
  </div>

  <div class="card mt-2">
    <div class="card-head"><div><h2>Activity log</h2><p>Last 200 events, including admin actions</p></div></div>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>When</th><th>User</th><th>Event</th><th>Detail</th></tr></thead><tbody>
      ${(data.activity || [])
        .map(
          (a) => `<tr><td class="nowrap">${esc(fmtDateTime(a.created_at))}</td><td>${esc(a.name || '—')}<div class="small dim">${esc(a.email || '')}</div></td><td>${esc(a.type)}</td><td class="small">${esc(a.detail || '')}</td></tr>`
        )
        .join('')}
    </tbody></table></div>
  </div>`;
}

function resizeImage(file, max) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read_failed'));
    reader.onload = () => {
      if (String(reader.result).startsWith('data:image/svg')) return resolve(reader.result);
      const img = new Image();
      img.onerror = () => reject(new Error('decode_failed'));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

void LANGS;
void localized;
