# Garde-onglets

Extension Chrome qui affiche une modale « Autoriser / Bloquer » quand un site essaie d'ouvrir un nouvel onglet ou une nouvelle fenêtre.

## Installation

1. Dézippe le dossier `garde-onglets` dans un endroit fixe, par ex. `C:\Users\<toi>\Extensions\garde-onglets` (pas dans Téléchargements ni dans un dossier OneDrive).
2. Ouvre `chrome://extensions` et active le **Mode développeur**.
3. Clique sur **Charger l'extension non empaquetée** et choisis le dossier `garde-onglets` (celui qui contient `manifest.json`).
4. **Recharge les onglets déjà ouverts** (F5). Sinon l'extension n'y est pas active.

### Mise à jour

Remplace les fichiers du dossier puis clique sur la flèche ↻ de l'extension dans `chrome://extensions`. Recharge ensuite tes onglets.

## Ce qui est intercepté

Deux niveaux de protection:

1. **Dans la page**: `window.open`, les liens `target="_blank"`, les liens « cliqués » par script (même invisibles), `form.submit()`, les iframes vides utilisées pour contourner le blocage. La modale s'affiche *avant* l'ouverture.
2. **Filet de sécurité**: si un onglet s'ouvre malgré tout depuis une page sans que tu l'aies demandé, il est fermé tout de suite et la modale te propose de le rouvrir.

Ne sont **pas** interceptés, parce que c'est toi qui demandes l'ouverture: Ctrl/Cmd + clic, Maj + clic, clic molette, « Ouvrir dans un nouvel onglet » du clic droit.

## Utilisation

- **Autoriser** ouvre l'onglet. **Bloquer** (ou Échap, ou un clic à côté) l'annule.
- « Retenir mon choix pour ce site » enregistre la règle pour tout le domaine.
- L'icône de l'extension permet de la désactiver, de régler le site courant (Demander / Toujours autoriser / Toujours bloquer) et de gérer la liste.

Sur les sites de streaming, la pub s'ouvre souvent au même clic que la vidéo. Dans ce cas, la vidéo se lance normalement dans l'onglet et la pub est bloquée sans modale.

## Limites

- Quand une ouverture passe par la modale, le site ne récupère pas la fenêtre ouverte. Les connexions par popup (Google, Microsoft, paiement) peuvent échouer. Mets ces sites en « Toujours autoriser ».
- Un onglet rattrapé par le filet de sécurité a eu le temps de commencer à charger avant d'être fermé.
- Ne s'applique pas aux pages internes de Chrome (`chrome://`, Chrome Web Store).
- C'est un outil de confort, pas une protection de sécurité.

## Si des onglets s'ouvrent encore

- Vérifie que l'onglet a été rechargé depuis l'installation ou la mise à jour.
- Ouvre l'icône de l'extension sur le site: il ne doit pas être en « Toujours autoriser » et l'extension doit être activée.
- Dans `chrome://extensions`, regarde s'il y a un bouton **Erreurs** sur Garde-onglets.
