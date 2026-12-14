# Tab Guard

A Chrome extension that asks before a website opens a new tab or window.

When a page tries to open something you didn't ask for, Tab Guard stops it and shows a dialog where you can **Allow** or **Block** it, and remember your choice for that site. It's especially handy on streaming sites where clicking a video also opens an ad in a new tab.

> The extension's UI is currently in French ("Garde-onglets"). A French README is available in [`extension/README.md`](extension/README.md).

## Features

- **Confirmation dialog** before any new tab or window opened by a page
- **Per-site rules**: Ask (default), Always allow or Always block
- **Two layers of protection**
  - *In-page interception* catches `window.open`, `target="_blank"` links and forms, links clicked by scripts (even detached ones), `form.submit()` and blank-iframe tricks
  - *Safety net*: if a tab still slips through, it's closed right away and the dialog offers to reopen it
- **Respects your intent**: Ctrl/Cmd + click, Shift + click, middle click and "Open link in new tab" from the context menu are never blocked
- **Toolbar popup** to toggle the extension, set the rule for the current site and manage saved sites
- Light and dark mode
- No tracking, no network requests and no external dependencies

## Installation

The extension isn't on the Chrome Web Store yet, so you load it as an unpacked extension.

1. Clone or download this repository:
   ```bash
   git clone https://github.com/MagicMike0/mm0-tab-guard.git
   ```
2. Keep the folder in a permanent location. Avoid your Downloads folder or a cloud-synced folder like OneDrive.
3. Open `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the **`extension`** folder (the one that contains `manifest.json`).
5. **Reload the tabs you already have open**, because the extension only runs on pages loaded after installation.

### Updating

Pull the latest changes (or replace the files), click the ↻ button on the extension card in `chrome://extensions`, then reload your tabs.

## Usage

| Action | Result |
|---|---|
| **Allow** | Opens the tab |
| **Block**, `Esc` or clicking outside the dialog | Cancels it |
| "Remember my choice for this site" | Saves the rule for the whole domain |
| Toolbar icon | Enable/disable, change the current site's rule, manage saved sites |

If a site relies on popups (Google/Microsoft sign-in, payment pages), set it to **Always allow**.

## How it works

```
┌──────────────────────── Web page ───────────────────────┐
│  inject.js (MAIN world)                                  │
│  hooks window.open, link.click(), dispatchEvent,         │
│  form.submit(), iframe contentWindow                     │
│        │ CustomEvent (request / allow / deny)            │
│        ▼                                                 │
│  content.js (isolated world)                             │
│  settings, link/form interception, dialog UI             │
└────────┬─────────────────────────────────────────────────┘
         │ chrome.runtime messages (authorize / relay)
         ▼
  background.js (service worker)
  safety net: webNavigation.onCreatedNavigationTarget
  closes unauthorized tabs and asks the page to show the dialog
```

- **`inject.js`** runs in the page's own JavaScript context at `document_start`, before any site script, so it can wrap the APIs sites use to open tabs. It doesn't decide anything itself: it forwards each request and replays the original action only if you allow it.
- **`content.js`** runs in the extension's isolated world. It reads your settings, intercepts `target="_blank"` links and forms, and renders the dialog in a closed Shadow DOM so the page's CSS can't affect it. Requests coming from iframes are relayed so the dialog always appears on the main page.
- **`background.js`** is the safety net. Every tab opened from a page (including `noopener` ones) is checked: unless you just authorized it (dialog, modifier click, middle click, context menu), it's closed and the dialog offers to reopen it. Each authorization is valid for a single tab.

## Permissions

| Permission | Why |
|---|---|
| `<all_urls>` content scripts | Intercept new tabs on any site |
| `storage` | Save your settings and per-site rules |
| `tabs` | Read the source tab's URL and close unauthorized tabs |
| `webNavigation` | Detect tabs opened from a page, including `noopener` ones |
| `activeTab` | Show the current site in the popup |

## Limitations

- When an opening goes through the dialog, the site doesn't get a reference to the new window. Popup-based sign-in flows may break, so use **Always allow** on those sites.
- A tab caught by the safety net may start loading before it's closed.
- Doesn't run on Chrome internal pages (`chrome://`, Chrome Web Store).
- Desktop only: Chrome on Android and iOS doesn't support extensions.
- This is a convenience tool, not a security boundary. A determined site can still find ways around it.

## Project structure

```
.
├── README.md            # This file
├── LICENSE              # MIT
└── extension/           # Load this folder in chrome://extensions
    ├── manifest.json    # Manifest V3
    ├── inject.js        # Page-context hooks (MAIN world)
    ├── content.js       # Settings, interception, dialog UI (isolated world)
    ├── background.js    # Safety net service worker
    ├── popup.html       # Toolbar popup
    ├── popup.js
    └── README.md        # French README
```

## Troubleshooting

New tabs still opening?

1. Make sure the tab was reloaded after installing or updating the extension.
2. Click the toolbar icon on that site: the extension must be enabled and the site must not be set to **Always allow**.
3. Check for an **Errors** button on the extension card in `chrome://extensions`.

If a site still gets through, please [open an issue](../../issues) with the URL and what you clicked.

## Contributing

Issues and pull requests are welcome. There's no build step: edit the files in `extension/`, click ↻ in `chrome://extensions` and reload the test page.

## License

[MIT](LICENSE)
