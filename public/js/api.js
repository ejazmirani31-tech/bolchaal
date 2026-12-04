export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const type = res.headers.get('content-type') || '';
  let data = null;
  if (type.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `http_${res.status}`);
    err.status = res.status;
    err.code = data && data.error;
    err.data = data;
    throw err;
  }
  return data;
}

export function errorText(err, lang = 'en') {
  if (!err) return '';
  if (err.data && err.data.message) {
    const m = err.data.message;
    if (typeof m === 'string') return m;
    return m[lang] || m.en || '';
  }
  if (!navigator.onLine) {
    return lang === 'ur'
      ? 'انٹرنیٹ نہیں ہے۔ صرف ڈاؤن لوڈ شدہ سبق کام کریں گے۔'
      : lang === 'sk'
        ? 'انٹرنیٹ کائنی۔ صرف ڈاؤن لوڈ تھئے سبق کم کریسن۔'
        : 'You appear to be offline. Only downloaded lessons will work.';
  }
  return lang === 'ur' ? 'کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔' : lang === 'sk' ? 'کُجھ غلط تھی ڳیا۔ ولا کوشش کرو۔' : 'Something went wrong. Please try again.';
}
