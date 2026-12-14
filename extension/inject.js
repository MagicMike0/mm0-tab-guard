// Exécuté dans le contexte de la page (world MAIN).
// Intercepte les façons dont un script peut ouvrir un nouvel onglet:
// window.open, lien « cliqué » par script (même hors de la page), form.submit(),
// et window.open d'une iframe vide créée pour contourner le blocage.
// La décision et la modale sont gérées par content.js (monde isolé de l'extension).
(() => {
  const FLAG = '__gardeOngletsInjected';
  if (window[FLAG]) return;

  const SAME_WINDOW = ['_self', '_parent', '_top'];
  const fireEvent = EventTarget.prototype.dispatchEvent;
  const pending = new Map();
  let mode = 'ask'; // 'ask' | 'allow' | 'block'
  let seq = 0;

  const fire = (name, detail) =>
    fireEvent.call(window, new CustomEvent(name, { detail: detail ? JSON.stringify(detail) : null }));

  const parse = (e) => {
    try {
      return JSON.parse(e.detail) || {};
    } catch {
      return {};
    }
  };

  window.addEventListener('garde-onglets:config', (e) => {
    mode = parse(e).mode || 'ask';
  });
  window.addEventListener('garde-onglets:allow', (e) => {
    const action = pending.get(parse(e).id);
    pending.clear();
    if (action) action();
  });
  window.addEventListener('garde-onglets:deny', () => pending.clear());

  function request(info, action) {
    const id = `r${++seq}-${Math.random().toString(36).slice(2)}`;
    pending.set(id, action);
    fire('garde-onglets:request', { ...info, id });
  }

  // Pendant qu'on rejoue une action autorisée, content.js ne doit pas la re-bloquer.
  function bypass(fn) {
    fire('garde-onglets:bypass', { on: true });
    try {
      return fn();
    } finally {
      fire('garde-onglets:bypass', { on: false });
    }
  }

  const opensNewContext = (target, fallback) => {
    const t = target == null || target === '' ? fallback : String(target).trim().toLowerCase();
    return !!t && !SAME_WINDOW.includes(t);
  };

  const resolve = (url, win) => {
    try {
      return new URL(url == null || url === '' ? 'about:blank' : String(url), win.location.href).href;
    } catch {
      return String(url || 'about:blank');
    }
  };

  const isLink = (el) => el && el.nodeType === 1 && (el.localName === 'a' || el.localName === 'area');

  function guardsLink(el) {
    if (mode === 'allow' || el.hasAttribute('download')) return false;
    const href = el.getAttribute('href');
    if (href == null || /^\s*javascript:/i.test(href)) return false;
    const target =
      el.getAttribute('target') ?? el.ownerDocument?.querySelector('base[target]')?.getAttribute('target') ?? '';
    return opensNewContext(target, '');
  }

  const disguise = (fn, name) => {
    Object.defineProperty(fn, 'toString', { value: () => `function ${name}() { [native code] }` });
    return fn;
  };

  function patch(obj, key, wrapper) {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return;
    Object.defineProperty(obj, key, { ...desc, value: disguise(wrapper(desc.value), key) });
  }

  function install(win) {
    try {
      if (win[FLAG]) return;
      Object.defineProperty(win, FLAG, { value: true });
    } catch {
      return; // fenêtre d'une autre origine: inaccessible
    }

    // 1. window.open
    const origOpen = win.open;
    Object.defineProperty(win, 'open', {
      configurable: true,
      writable: true,
      value: disguise(function open(url, target, features) {
        const args = arguments;
        if (mode === 'allow' || !opensNewContext(target, '_blank')) return origOpen.apply(win, args);
        request({ url: resolve(url, win), kind: 'script' }, () => origOpen.apply(win, args));
        return null;
      }, 'open'),
    });

    // 2. lien.click() par script (y compris sur un lien jamais ajouté à la page)
    patch(win.HTMLElement.prototype, 'click', (orig) =>
      function click() {
        if (!(isLink(this) && guardsLink(this))) return orig.call(this);
        const el = this;
        request({ url: el.href, kind: 'script' }, () => bypass(() => orig.call(el)));
      }
    );

    // 3. lien.dispatchEvent(new MouseEvent('click'))
    patch(win.EventTarget.prototype, 'dispatchEvent', (orig) =>
      function dispatchEvent(ev) {
        if (!(ev && ev.type === 'click' && isLink(this) && guardsLink(this))) return orig.call(this, ev);
        const el = this;
        request({ url: el.href, kind: 'script' }, () =>
          bypass(() => orig.call(el, new win.MouseEvent('click', { bubbles: true, cancelable: true })))
        );
        return false;
      }
    );

    // 4. form.submit() vers un nouvel onglet (ne déclenche pas d'événement submit)
    patch(win.HTMLFormElement.prototype, 'submit', (orig) =>
      function submit() {
        const target =
          this.getAttribute('target') ?? this.ownerDocument?.querySelector('base[target]')?.getAttribute('target') ?? '';
        if (mode === 'allow' || !opensNewContext(target, '')) return orig.call(this);
        const form = this;
        request({ url: form.action, kind: 'formulaire' }, () => orig.call(form));
      }
    );

    // 5. iframe vide utilisée pour récupérer un window.open « propre »
    for (const key of ['contentWindow', 'contentDocument']) {
      const proto = win.HTMLIFrameElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, key);
      if (!desc?.get) continue;
      Object.defineProperty(proto, key, {
        ...desc,
        get: disguise(function () {
          const value = desc.get.call(this);
          const child = key === 'contentWindow' ? value : value?.defaultView;
          if (child) install(child);
          return value;
        }, `get ${key}`),
      });
    }
  }

  install(window);

  // Demande la config au script de l'extension s'il est déjà prêt.
  fire('garde-onglets:hello');
})();
