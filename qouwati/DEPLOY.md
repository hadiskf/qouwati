# Qouwati – how the site runs

## Where things live
- `content/posts/*.json` – one file per diary entry (English and Arabic side by side)
- `content/site/*.json` – booking & contact details, photos, topics, tips, FAQs, affirmations, resources
  (photos.json: hero, Aya's photo and link-preview picture; the build writes them into index.html / links.html)
- `admin/` – Aya's editor (qouwati.com/admin)
- `content/site/site.json` – Website & buttons + Chat settings (texts EN/AR, links, show/hide, section order,
  colours, fonts, chat on/off and greeting). The build writes them into `<script id="site-config">` of
  index.html / links.html; `assets/site-config.js` applies them. `data/site-defaults.json` (built) lists
  everything editable for the editor.
- `netlify/functions/stats.mjs` – privacy-friendly visit counter (`/api/hit`, daily totals in Netlify Blobs,
  no cookies or IPs) shown in /admin → Stats. History/Undo uses GitHub commits made by the editor.
- `tools/build.py` – turns `content/` into `data/content.json` and `sitemap.xml` on every deploy
- `netlify/functions/` – chat, comments, reactions, newsletter, analytics

Aya never touches code: she edits in /admin, each Save is a commit to GitHub, Netlify rebuilds (~1 minute).

## Netlify settings (Site configuration → Build & deploy)
| Setting | Value |
|---|---|
| Base directory | `qouwati` |
| Build command | `python3 tools/build.py` (also set in netlify.toml) |
| Publish directory | `.` (relative to the base directory) |
| Functions directory | `netlify/functions` |

## Aya's editor (qouwati.com/admin)
Aya signs in with one username and password – no GitHub account. Saves go to the
content files through `netlify/functions/admin.mjs`, which holds the GitHub key; Netlify
then rebuilds. 5 wrong passwords block that connection for 15 minutes.

One-time setup (Netlify → Project configuration → Environment variables):
| Name | Value |
|---|---|
| `ADMIN_USERNAME` | the username Aya types |
| `ADMIN_PASSWORD` | her password, at least 10 characters (changing it signs everyone out) |
| `GITHUB_TOKEN` | GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate: Repository access *Only select repositories* → `hadiskf/qouwati`; Permissions → Repository → **Contents: Read and write**. Pick the longest expiry and renew it before it ends (the editor says so if it expires). |

After adding them, trigger a new deploy so the functions see them.

## Environment variables (Netlify → Site configuration → Environment variables)
| Name | Used for |
|---|---|
| `GROQ_API_KEY` | "Ask Qouwati" chat answers (without it the chat still lists matching posts) |
| `CHAT_ENABLED` | set to `false` to switch the chat off |
| `CHAT_DAILY_CAP` | optional daily limit on chat requests |
| `CHAT_MODELS`, `GROQ_BASE_URL` | optional overrides |
| `NETLIFY_SITE_ID`, `NETLIFY_TOKEN` | storage for comments, reactions and newsletter sign-ups (Site ID from Site configuration; token from User settings → Applications → Personal access tokens) |

## Domain (GoDaddy)
Netlify → Domain management → Add `qouwati.com`, then point the GoDaddy DNS to Netlify as shown there.

## Run locally
```
python3 tools/build.py
python3 -m http.server 8000   # then open http://localhost:8000
```
