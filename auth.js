/* 登录：用账号+密码解密 auth.json（AES-GCM + PBKDF2）。
 * 网页里不存明文密码；auth.json 由 tools/make-auth.mjs 生成。
 * 解密出的内容里可以带上 DeepSeek Key / GitHub 同步令牌，登录后自动填好（可选）。
 */
window.HZ_AUTH = (() => {
  'use strict';
  const LS_KEY = 'hz_login';
  const LS_CRED = 'hz_cred'; // 这台设备记住的账号，之后换 Key / 改配置都自动重新登录
  const $ = (s) => document.querySelector(s);
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  async function fetchAuth() {
    try {
      const r = await fetch('auth.json', { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }

  async function decrypt(auth, user, pass) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', enc.encode(`${user.trim()}\n${pass}`), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64(auth.salt), iterations: auth.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(auth.iv) }, key, b64(auth.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  function showApp() {
    $('#loginView').classList.add('hidden');
    $('#app').classList.remove('hidden');
  }

  // 返回 Promise：已登录 → null；刚登录成功 → 解密出的配置对象
  async function require() {
    const auth = await fetchAuth();
    const saved = localStorage.getItem(LS_KEY);
    // 已登录过，配置也没变（没网时也放行）
    if (saved && (!auth || saved === auth.salt)) { showApp(); return null; }
    // 配置更新过（比如换了 Key）：用这台设备记住的账号自动重新登录，不打扰老人
    let cred = null;
    try { cred = JSON.parse(localStorage.getItem(LS_CRED)); } catch { /* ignore */ }
    if (auth && cred && cred.user && cred.pass) {
      try {
        const payload = await decrypt(auth, cred.user, cred.pass);
        localStorage.setItem(LS_KEY, auth.salt);
        showApp();
        return payload || {};
      } catch { /* 密码改过了，才需要重新输入 */ }
    }

    $('#loginView').classList.remove('hidden');
    const form = $('#loginForm');
    const err = $('#loginError');
    if (!auth) err.textContent = '登录配置加载失败，请检查网络后刷新页面。';

    return new Promise((resolve) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const a = auth || await fetchAuth();
        if (!a) { err.textContent = '网络不通，请稍后再试。'; return; }
        if (!window.crypto?.subtle) { err.textContent = '请用 https 地址打开本网页。'; return; }
        $('#loginBtn').disabled = true;
        err.textContent = '正在登录…';
        try {
          const payload = await decrypt(a, form.elements.user.value, form.elements.pass.value);
          localStorage.setItem(LS_KEY, a.salt);
          localStorage.setItem(LS_CRED, JSON.stringify({ user: form.elements.user.value.trim(), pass: form.elements.pass.value }));
          err.textContent = '';
          showApp();
          resolve(payload || {});
        } catch {
          err.textContent = '账号或密码不对，请再试一次。';
          form.elements.pass.value = '';
        } finally {
          $('#loginBtn').disabled = false;
        }
      });
    });
  }

  function logout() {
    localStorage.removeItem(LS_KEY);
    localStorage.removeItem(LS_CRED);
    location.reload();
  }

  return { require, logout };
})();
