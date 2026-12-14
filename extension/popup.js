const DEFAULTS = { enabled: true, sites: {} };
const LABELS = { allow: 'Autorisé', block: 'Bloqué' };
let state = { ...DEFAULTS };
let host = null;

async function init() {
  state = await chrome.storage.local.get(DEFAULTS);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const u = new URL(tab?.url || '');
    if (u.protocol === 'http:' || u.protocol === 'https:') host = u.hostname;
  } catch {}

  document.getElementById('enabled').addEventListener('change', (e) => save({ enabled: e.target.checked }));
  render();
}

async function save(patch) {
  Object.assign(state, patch);
  await chrome.storage.local.set(patch);
  render();
}

function setSite(name, mode) {
  const sites = { ...state.sites };
  if (mode === 'ask') delete sites[name];
  else sites[name] = mode;
  save({ sites });
}

function render() {
  document.getElementById('enabled').checked = state.enabled;

  const current = document.getElementById('current');
  current.replaceChildren();
  if (host) {
    const row = document.createElement('div');
    row.className = 'row';
    const name = document.createElement('span');
    name.className = 'host';
    name.textContent = host;
    const select = document.createElement('select');
    for (const [value, label] of [['ask', 'Demander'], ['allow', 'Toujours autoriser'], ['block', 'Toujours bloquer']]) {
      select.add(new Option(label, value));
    }
    select.value = state.sites[host] || 'ask';
    select.addEventListener('change', () => setSite(host, select.value));
    row.append(name, select);
    current.append(row);
  } else {
    current.innerHTML = '<span class="muted">Pas disponible sur cette page.</span>';
  }

  const list = document.getElementById('list');
  list.replaceChildren();
  const entries = Object.entries(state.sites).sort(([a], [b]) => a.localeCompare(b));
  document.getElementById('empty').hidden = entries.length > 0;
  for (const [name, mode] of entries) {
    const li = document.createElement('li');
    const n = document.createElement('span');
    n.className = 'name';
    n.textContent = name;
    const badge = document.createElement('span');
    badge.className = `badge ${mode}`;
    badge.textContent = LABELS[mode] || mode;
    const del = document.createElement('button');
    del.className = 'del';
    del.title = 'Retirer (revenir à « Demander »)';
    del.textContent = '✕';
    del.addEventListener('click', () => setSite(name, 'ask'));
    li.append(n, badge, del);
    list.append(li);
  }
}

init();
