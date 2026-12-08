# Qouwati

Bilingual site (English `/`, Arabic `/ar/`) with a no-code editor at **`/admin/`**.
Aya writes in the editor → it saves to GitHub → Netlify rebuilds the site → live in about a minute.

```
content/                 ← everything the editor changes
  posts/en/<slug>.json   English posts  (title, date, cover, topics, moods, summary, text in Markdown)
  posts/ar/<slug>.json   Arabic versions (optional – same file name)
  moods.json             "How are you feeling today?" options
  home.html, home.ar.html, i18n.json   homepage layout + interface text (edit by hand)
assets/ css/ js/         static files (covers uploaded in the editor go to assets/img/covers/)
admin/                   the editor (Sveltia CMS) + its settings, config.yml
tools/build.py           builds everything into dist/  (Python 3.8+, no packages needed)
netlify.toml             tells Netlify: run tools/build.py, publish dist/
```

---

## One-time setup (Hadi, ~15 minutes)

1. **GitHub repo.** Create a *private* repository (e.g. `qouwati-site`) and push this folder to the `main` branch. `dist/` is in `.gitignore`, so don't push it.
2. **Netlify.** *Add new project → Import an existing project → GitHub →* choose the repo. Build settings are read from `netlify.toml` automatically. Deploy.
   (If the site was uploaded by drag-and-drop before, use this Git-connected project instead.)
3. **GitHub sign-in for the editor.**
   - GitHub → *Settings → Developer settings → OAuth Apps → New OAuth App*
     - Homepage URL: the Netlify site URL
     - Authorization callback URL: `https://api.netlify.com/auth/done`
   - Copy the **Client ID**, generate a **Client secret**.
   - Netlify → *Project configuration → Security → OAuth* (not "Identity") → *Install provider → GitHub* → paste both.
4. **Point the editor at the repo.** In `admin/config.yml`, set `repo: OWNER/REPO` (e.g. `hadiskaff/qouwati-site`). Commit and push.
5. **Give Aya access.** She creates a free GitHub account; in the repo go to *Settings → Collaborators → Add people*, invite her with **Write** access, and she accepts the email.
6. **Domain.** Once the final address is known, set `SITE_URL` at the top of `tools/build.py` (e.g. `https://qouwati.com`) and push. This turns on `sitemap.xml`, the hreflang links between languages and the share-preview URLs.

**Cloudflare Pages instead of Netlify:** connect the repo with build command `python3 tools/build.py` and output directory `dist`. The editor's GitHub sign-in then needs the free [Sveltia CMS Authenticator](https://github.com/sveltia/sveltia-cms-auth) worker. Deploy it, then add `base_url: <worker URL>` under `backend:` in `admin/config.yml`.

---

## For Aya: writing a post

1. Go to **your-site/admin/** and choose **Sign In with GitHub** (only the first time; it remembers you). It works on a phone too.
2. **Diary → New.**
3. Fill in **Title**, **Cover image** (*Browse → Upload*: any photo works; it's resized and location data is removed automatically), **Topics**, **Suggest this post when someone feels…**, **Short summary** and **Text**.
   - Use the toolbar for **bold**, *italic*, links, headings and lists.
4. **Arabic (optional):** click the **Arabic** tab → **Enable Arabic** → write the Arabic title, summary and text. Date, cover, topics and moods are shared automatically. Without Arabic, the Arabic site shows the English post with a "بالإنجليزية" badge.
5. Click **Save**. The site updates in about a minute.

Editing or deleting works the same way: open the post, change it, Save (or ⋮ → Delete).
Every save is kept in GitHub's history, so any mistake can be undone.

**Settings → Mood check-in** lets you reword the six moods and their messages in both languages.

---

## Building locally (optional)

```
python3 tools/build.py          # → dist/
python3 -m http.server -d dist  # → http://localhost:8000
```
To use the editor on your own computer without GitHub: build, serve `dist/` as above, open `http://localhost:8000/admin/` in Chrome or Edge, choose **Work with Local Repository** and select this folder. Changes are written straight into `content/`.

Uploading by hand (no Git): run the build and drag the **`dist/`** folder onto Netlify (the editor needs the Git setup above).

## Settings (top of `tools/build.py`)

- `SITE_URL`: the final address, which enables the sitemap and hreflang links.
- `CALENDLY_URL`: the booking link; leave empty to hide every "Book a Session" button.
- `TOPICS`: the topic list. If you add one, also add it to `tags` in `content/i18n.json` and to the Topics options in `admin/config.yml`.

## Updating the editor

`admin/index.html` loads a pinned, integrity-checked Sveltia CMS version. To update, change the version number in the URL and replace the `integrity` value with:

```
curl -s https://unpkg.com/@sveltia/cms@NEW_VERSION/dist/sveltia-cms.js | openssl dgst -sha384 -binary | openssl base64 -A
```
(prefix the result with `sha384-`). Test `/admin/` after updating.

## Notes

- Emoji are Twemoji images (`assets/emoji/`), so they look the same on Windows, Mac, Android and iPhone. New emoji are downloaded during the build.
- No third-party scripts on the public site and no tracking. The mood check-in stores nothing. Only Google Fonts loads from outside.
- The security policy is a `<meta>` tag in each page; other security headers are in `dist/_headers` (generated).
- Arabic is written in the plural ("أنتم") so it addresses everyone without choosing a gender.
- Icon font project: `tools/icomoon-selection.json` (import at icomoon.io to add icons).
