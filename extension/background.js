// Filet de sécurité: si un onglet s'ouvre depuis une page sans que tu l'aies demandé
// (modale acceptée, Ctrl/Cmd + clic, clic molette, menu clic droit), on le ferme
// et on te propose de le rouvrir.
const DEFAULTS = { enabled: true, sites: {} };
// tabId -> liste d'échéances: chaque autorisation vaut pour UN seul onglet.
const authorized = new Map();

function consumeAuthorization(tabId) {
  const now = Date.now();
  const list = (authorized.get(tabId) || []).filter((until) => until > now);
  const ok = list.length > 0;
  if (ok) list.shift();
  authorized.set(tabId, list);
  return ok;
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.tab?.id == null) return;
  if (msg?.type === 'authorize') {
    const list = authorized.get(sender.tab.id) || [];
    list.push(Date.now() + (msg.ms || 3000));
    authorized.set(sender.tab.id, list.slice(-5));
  } else if (msg?.type === 'relay' && msg.payload) {
    // Une iframe demande à la page principale d'afficher la modale ou le message.
    chrome.tabs.sendMessage(sender.tab.id, msg.payload, { frameId: 0 }).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener((tabId) => authorized.delete(tabId));

// Déclenché pour tout onglet/fenêtre ouvert depuis une page (même en noopener).
// Ctrl+T, favoris, barre d'adresse ne passent pas par là.
chrome.webNavigation.onCreatedNavigationTarget.addListener((d) => {
  // Petit délai pour laisser arriver l'autorisation envoyée par la page.
  setTimeout(() => check(d.tabId, d.sourceTabId, d.url), 400);
});

async function check(tabId, openerId, firstUrl) {
  if (consumeAuthorization(openerId)) return;

  let opener;
  try {
    opener = await chrome.tabs.get(openerId);
  } catch {
    return;
  }
  let host;
  try {
    const u = new URL(opener.url || '');
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    host = u.hostname;
  } catch {
    return;
  }

  const settings = await chrome.storage.local.get(DEFAULTS);
  if (!settings.enabled) return;
  const mode = settings.sites[host] || 'ask';
  if (mode === 'allow') return;

  let tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return; // déjà fermé
  }
  const url = firstUrl || tab.pendingUrl || tab.url || '';

  // On ne ferme que si la page d'origine peut afficher la modale ou le message,
  // sinon l'onglet disparaîtrait sans explication (page pas rechargée depuis l'installation).
  try {
    await chrome.tabs.sendMessage(openerId, { type: 'ping' }, { frameId: 0 });
  } catch {
    return;
  }

  await chrome.tabs.remove(tabId).catch(() => {});
  await chrome.tabs.update(openerId, { active: true }).catch(() => {});
  if (opener.windowId != null) chrome.windows.update(opener.windowId, { focused: true }).catch(() => {});
  chrome.tabs
    .sendMessage(openerId, { type: mode === 'block' ? 'blocked' : 'caught', url }, { frameId: 0 })
    .catch(() => {});
}
