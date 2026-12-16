# Qouwati – how the site runs

## Where things live
- `content/posts/*.json` – one file per diary entry (English and Arabic side by side)
- `content/site/*.json` – booking & contact details, topics, tips, FAQs, affirmations, resources
- `admin/` – Aya's editor (qouwati.com/admin)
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

## Aya's editor (one-time setup)
1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App
   - Homepage URL: `https://qouwati.com`
   - Authorization callback URL: `https://api.netlify.com/auth/done`
2. Copy the Client ID and generate a Client secret.
3. Netlify → Site configuration → Access & security → OAuth → Install provider → GitHub → paste both.
4. GitHub repo `hadiskf/qouwati` → Settings → Collaborators → add Aya's GitHub account (Write).

Only accounts with write access to the repo can sign in and save. Visitors cannot edit anything.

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
