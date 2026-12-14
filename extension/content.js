// Monde isolé de l'extension: réglages, interception des liens/formulaires, modale.
(() => {
  if (window.__gardeOngletsLoaded) return;
  window.__gardeOngletsLoaded = true;

  const DEFAULTS = { enabled: true, sites: {} };
  let settings = { ...DEFAULTS };
  let ready = false;
  let modalOpen = false;
  let bypass = false; // action autorisée en cours de rejeu par inject.js
  let bypassNextSubmit = false;

  // Clé du site = domaine de l'onglet (même depuis une iframe).
  const siteKey = (() => {
    try {
      const anc = location.ancestorOrigins;
      if (anc && anc.length) return new URL(anc[anc.length - 1]).hostname;
    } catch {}
    return location.hostname;
  })();

  const modeFor = () => (!settings.enabled ? 'allow' : settings.sites[siteKey] || 'ask');

  const fire = (name, detail) =>
    window.dispatchEvent(new CustomEvent(name, { detail: detail ? JSON.stringify(detail) : null }));

  const pushConfig = () => fire('garde-onglets:config', { mode: modeFor() });

  const loadSettings = async () => {
    try {
      settings = await chrome.storage.local.get(DEFAULTS);
      ready = true;
      pushConfig();
    } catch {}
  };

  loadSettings();
  try {
    chrome.storage.onChanged.addListener((_, area) => area === 'local' && loadSettings());
  } catch {}
  window.addEventListener('garde-onglets:hello', () => ready && pushConfig());
  window.addEventListener('garde-onglets:bypass', (e) => {
    try {
      bypass = !!JSON.parse(e.detail).on;
    } catch {}
  });

  // Prévient le filet de sécurité (background.js) qu'un onglet va s'ouvrir avec ton accord.
  function authorize(ms = 3000) {
    try {
      chrome.runtime.sendMessage({ type: 'authorize', ms }).catch(() => {});
    } catch {}
  }

  async function remember(mode) {
    if (!siteKey) return;
    try {
      const { sites } = await chrome.storage.local.get({ sites: {} });
      sites[siteKey] = mode;
      await chrome.storage.local.set({ sites });
    } catch {}
  }

  // ---------- Ouvertures voulues par toi: on laisse passer ----------
  const isLinkEvent = (e) => e.composedPath().some((n) => n instanceof Element && n.matches('a[href], area[href]'));
  window.addEventListener('mousedown', (e) => e.button === 1 && authorize(), true);
  window.addEventListener('contextmenu', (e) => isLinkEvent(e) && authorize(20000), true);
  window.addEventListener(
    'keydown',
    (e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.shiftKey) && authorize(),
    true
  );

  // ---------- Règles de cible ----------
  const baseTarget = () => document.querySelector('base[target]')?.getAttribute('target') || '';

  function opensNewContext(target) {
    const t = (target || '').trim().toLowerCase();
    if (!t || ['_self', '_parent', '_top'].includes(t)) return false;
    if (t !== '_blank') {
      // Cible nommée qui correspond à une iframe de la page: pas un nouvel onglet.
      try {
        if (document.querySelector(`iframe[name="${CSS.escape(target)}"], frame[name="${CSS.escape(target)}"]`)) return false;
      } catch {}
    }
    return true;
  }

  // ---------- Demandes venant des scripts de la page (inject.js) ----------
  window.addEventListener('garde-onglets:request', (e) => {
    let req;
    try {
      req = JSON.parse(e.detail);
    } catch {
      return;
    }
    const allow = () => {
      authorize();
      fire('garde-onglets:allow', { id: req.id });
    };
    const deny = () => fire('garde-onglets:deny');
    const mode = modeFor();
    if (mode === 'allow') return allow();
    if (mode === 'block') {
      deny();
      return toast(req.url);
    }
    ask({ url: req.url, kind: req.kind, onAllow: allow, onDeny: deny });
  });

  // ---------- Liens target="_blank" ----------
  window.addEventListener(
    'click',
    (e) => {
      if (bypass) return;
      const a = e.composedPath().find((n) => n instanceof Element && n.matches('a[href], area[href]'));
      if (!a || a.hasAttribute('download')) return;
      // Ctrl/Cmd/Maj + clic = ouverture voulue par toi.
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        if (e.isTrusted) authorize();
        return;
      }
      if (e.button !== 0 || e.altKey) return;
      const target = a.getAttribute('target') ?? baseTarget();
      if (!opensNewContext(target)) return;
      const url = a.href;
      if (!url || /^javascript:/i.test(url)) return;

      const mode = modeFor();
      if (mode === 'allow') return authorize();
      e.preventDefault();
      if (mode === 'block') return toast(url);

      const rel = (a.getAttribute('rel') || '').toLowerCase();
      const features = rel.includes('opener') && !rel.includes('noopener') ? '' : 'noopener';
      ask({ url, kind: 'lien', onAllow: () => openTab(url, target, features) });
    },
    true
  );

  // ---------- Formulaires target="_blank" ----------
  window.addEventListener('submit', (e) => {
    if (bypassNextSubmit) {
      bypassNextSubmit = false;
      return;
    }
    if (e.defaultPrevented) return; // le site gère l'envoi lui-même
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    const submitter = e.submitter || null;
    const target = submitter?.getAttribute('formtarget') ?? form.getAttribute('target') ?? baseTarget();
    if (!opensNewContext(target)) return;

    const mode = modeFor();
    if (mode === 'allow') return authorize();
    e.preventDefault();
    const url = submitter?.formAction || form.action;
    if (mode === 'block') return toast(url);

    ask({
      url,
      kind: 'formulaire',
      onAllow: () => {
        authorize();
        bypassNextSubmit = true;
        try {
          form.requestSubmit(submitter && submitter.form === form ? submitter : undefined);
        } finally {
          bypassNextSubmit = false;
        }
      },
    });
  });

  // ---------- Messages vers la page principale ----------
  // (onglets rattrapés par le filet de sécurité, demandes venant d'une iframe)
  const inTop = window === window.top;
  const relay = (payload) => {
    try {
      chrome.runtime.sendMessage({ type: 'relay', payload }).catch(() => {});
    } catch {}
  };

  if (inTop) {
    try {
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg?.type === 'ping') return sendResponse(true);
        if (msg?.type === 'blocked' || msg?.type === 'toast') return toast(msg.url);
        if (msg?.type === 'caught' || msg?.type === 'ask') {
          if (modalOpen) return toast(msg.url);
          ask({
            url: msg.url,
            kind: msg.type === 'caught' ? 'onglet' : msg.kind,
            onAllow: () => openTab(msg.url, '_blank', 'noopener'),
          });
        }
      });
    } catch {}
  }

  function openTab(url, target, features) {
    authorize();
    window.open(url, target || '_blank', features || '');
  }

  // ---------- UI ----------
  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .backdrop {
      position: fixed; inset: 0; z-index: 2147483647;
      display: flex; align-items: center; justify-content: center;
      background: rgba(0,0,0,.45); padding: 12px;
    }
    .box {
      width: 420px; max-width: 100%; border-radius: 12px; padding: 20px;
      background: #fff; color: #1f2328; box-shadow: 0 12px 40px rgba(0,0,0,.3);
      font-size: 14px; line-height: 1.45;
    }
    h2 { margin: 0 0 8px; font-size: 17px; font-weight: 600; }
    p { margin: 0 0 10px; }
    .site { color: #59636e; }
    .url {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px;
      background: #f3f4f6; border-radius: 6px; padding: 8px 10px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    label { display: flex; gap: 8px; align-items: center; margin: 14px 0 18px; cursor: pointer; user-select: none; }
    .actions { display: flex; justify-content: flex-end; gap: 8px; }
    button {
      font-size: 14px; padding: 8px 16px; border-radius: 8px; cursor: pointer;
      border: 1px solid #d0d7de; background: #f6f8fa; color: #1f2328;
    }
    button.allow { background: #1f6feb; border-color: #1f6feb; color: #fff; }
    button:focus-visible { outline: 2px solid #1f6feb; outline-offset: 2px; }
    .toast {
      position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; max-width: 360px;
      padding: 10px 14px; border-radius: 8px; font-size: 13px;
      background: #1f2328; color: #fff; box-shadow: 0 6px 20px rgba(0,0,0,.3);
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    @media (prefers-color-scheme: dark) {
      .box { background: #1f2328; color: #e6edf3; }
      .site { color: #9198a1; }
      .url { background: #2d333b; }
      button { background: #2d333b; border-color: #444c56; color: #e6edf3; }
      .toast { background: #e6edf3; color: #1f2328; }
    }
  `;

  function mount() {
    const host = document.createElement('garde-onglets-ui');
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    root.appendChild(style);
    (document.documentElement || document).appendChild(host);
    return { host, root };
  }

  function ask({ url, kind, onAllow, onDeny }) {
    if (!inTop) {
      // Dans une iframe: la modale s'affiche sur la page principale,
      // qui ouvrira elle-même l'onglet si tu autorises.
      onDeny?.();
      return relay({ type: 'ask', url, kind });
    }
    if (modalOpen) {
      // Une modale est déjà ouverte (ex. lien + window.open sur le même clic).
      onDeny?.();
      return;
    }
    modalOpen = true;

    const { host, root } = mount();
    const wrap = document.createElement('div');
    wrap.className = 'backdrop';
    wrap.innerHTML = `
      <div class="box" role="dialog" aria-modal="true" aria-labelledby="t">
        <h2 id="t">Ouvrir un nouvel onglet ?</h2>
        <p class="site"></p>
        <p class="url"></p>
        <label><input type="checkbox" class="remember"> Retenir mon choix pour ce site</label>
        <div class="actions">
          <button class="block">Bloquer</button>
          <button class="allow">Autoriser</button>
        </div>
      </div>`;
    root.appendChild(wrap);

    const origin =
      { script: 'via un script', lien: 'via un lien', formulaire: 'via un formulaire', onglet: '(onglet rattrapé et fermé)' }[kind] || '';
    wrap.querySelector('.site').textContent = `${siteKey || 'Cette page'} veut ouvrir une nouvelle fenêtre ${origin}`;
    const urlEl = wrap.querySelector('.url');
    urlEl.textContent = url || 'about:blank';
    urlEl.title = url || '';

    const rememberBox = wrap.querySelector('.remember');
    const close = () => {
      window.removeEventListener('keydown', onKey, true);
      host.remove();
      modalOpen = false;
    };
    const decide = (allow) => {
      if (rememberBox.checked) remember(allow ? 'allow' : 'block');
      close();
      if (allow) onAllow?.();
      else onDeny?.();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        decide(false);
      }
    };

    wrap.querySelector('.allow').addEventListener('click', () => decide(true));
    wrap.querySelector('.block').addEventListener('click', () => decide(false));
    wrap.addEventListener('click', (e) => e.target === wrap && decide(false));
    window.addEventListener('keydown', onKey, true);
    wrap.querySelector('.block').focus();
  }

  function toast(url) {
    if (!inTop) return relay({ type: 'toast', url });
    const { host, root } = mount();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = `Garde-onglets a bloqué ${url || 'un nouvel onglet'}`;
    el.title = url || '';
    root.appendChild(el);
    setTimeout(() => host.remove(), 3500);
  }
})();
