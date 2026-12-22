# Content Studio Hosting Guide

This package contains the full source code for **Content Studio**, a full-stack React + Vite + Express app that turns podcast episodes and event audio or transcripts (webinars, keynotes, panels, workshops) into human-sounding SEO blog posts, lead magnets (checklists, playbooks, workbooks, cheat sheets, 7-day plans, swipe files), social media posts, and custom social banners.

## What You Need Before Deploying

1. **Node.js 22 or newer** (or Docker, which handles this for you).
2. **A paid Gemini API key** from Google AI Studio (`https://aistudio.google.com/apikey`). A paid key is required for the social banner image generation feature; text, transcription, and lead magnet features work on the same key.
3. **Environment variables** to set on your hosting platform:
   - `GEMINI_API_KEY`: Your Gemini API key (keep this secret, server-side only).
   - `NODE_ENV`: `production`
   - `PORT`: `3000` (or let the hosting platform inject its own `PORT` automatically).

> Important: Do not put your real `GEMINI_API_KEY` inside code or commit a `.env` file to Git. Always set it in your host's Environment Variables / Secrets dashboard.

## Important Runtime Note

The backend entry point is `server.ts`. To run it cleanly in production on any Node host, use `npx tsx server.ts` (or move `tsx` into `dependencies` / use the included `Dockerfile`).

- **Install command:** `npm install`
- **Build command:** `npm run build`
- **Start command:** `NODE_ENV=production npx tsx server.ts`

Note: If your host skips `devDependencies` during production startup, use the included **Dockerfile** or run `npm install --include=dev` before building/starting so `tsx` and `vite` are available.

---

## Option 1: Run Locally First (Quick Check)

```bash
npm install
cp .env.example .env
# Edit .env and paste your real GEMINI_API_KEY
npm run dev
```

Open `http://localhost:3000` in your browser.

---

## Option 2: Deploy on Railway (Easiest)

1. Push the unzipped project folder to a private GitHub repository.
2. Go to Railway and choose **New Project > Deploy from GitHub repo**.
3. Select the repository. Railway automatically detects the included `Dockerfile` (or Node project).
4. Under **Variables**, add:
   - `GEMINI_API_KEY` = your key
   - `NODE_ENV` = `production`
5. Click **Deploy**. Railway provides a live HTTPS URL automatically.

---

## Option 3: Deploy on Render

1. Push the project folder to a GitHub or GitLab repository.
2. In Render, click **New + > Web Service** and connect the repository.
3. Choose **Docker** as the Runtime (recommended, uses the included `Dockerfile`), OR choose **Node** with:
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `NODE_ENV=production npx tsx server.ts`
4. Under **Environment**, add:
   - `GEMINI_API_KEY` = your key
   - `NODE_ENV` = `production`
5. Click **Create Web Service**.

Note: Render's free tier sleeps after inactivity. Use a paid instance if your team uploads large audio files frequently.

---

## Option 4: Deploy on DigitalOcean App Platform

1. Push the project folder to GitHub.
2. In DigitalOcean, go to **Apps > Create App** and pick the repository.
3. Select the **Dockerfile** (automatically detected).
4. Add `GEMINI_API_KEY` as an **Encrypted** environment variable and set `NODE_ENV=production`.
5. Set HTTP Port to `3000` and deploy.

---

## Option 5: Deploy on Fly.io

1. Install the Fly CLI (`flyctl`) and run `fly auth login`.
2. Inside the project folder, run:
   ```bash
   fly launch --no-deploy
   fly secrets set GEMINI_API_KEY="your_real_key_here" NODE_ENV="production"
   fly deploy
   ```
3. Ensure `internal_port = 3000` in the generated `fly.toml`.

---

## Option 6: Self-Host on Any Linux VPS (Ubuntu / Debian) with Docker

```bash
# 1. Copy or git clone the project to the server, then enter the folder
docker build -t content-studio .

# 2. Run on port 3000 (use -p 80:3000 or put Nginx/Caddy in front for HTTPS)
docker run -d \
  --name content-studio \
  --restart unless-stopped \
  -p 3000:3000 \
  -e GEMINI_API_KEY="your_real_key_here" \
  -e NODE_ENV="production" \
  content-studio
```

### Adding a Custom Domain + HTTPS (Caddy example)

```
contentstudio.yourdomain.com {
  reverse_proxy localhost:3000
}
```

### Increasing Upload Size if Using Nginx

The app accepts audio files up to 20 MB (base64 JSON payload up to 35 MB). If you place Nginx in front of the app, set:

```nginx
client_max_body_size 40M;
proxy_read_timeout 180s;
```

---

## Option 7: Self-Host on a VPS Without Docker (PM2)

```bash
npm install --include=dev
npm run build
npm install -g pm2

export GEMINI_API_KEY="your_real_key_here"
export NODE_ENV="production"
export PORT=3000

pm2 start "npx tsx server.ts" --name content-studio
pm2 save
pm2 startup
```

---

## Quick Troubleshooting

- **Missing or invalid API key error (403):** Confirm `GEMINI_API_KEY` is set in your host's environment variables and redeploy.
- **Image banner generation fails (429 or permission error):** Make sure the `GEMINI_API_KEY` belongs to a billing-enabled (paid) Google AI Studio project.
- **Audio upload fails with 413 Request Entity Too Large:** Increase your reverse proxy's max body size (`client_max_body_size 40M` in Nginx) and keep audio files under 20 MB.
- **Saved History note:** Episode history, generated blogs, lead magnets, and social posts are stored in each user's browser (`localStorage`). Banner PNGs are downloaded directly and not stored in `localStorage` to avoid browser storage limits.
- **Access control note:** The app does not include user login by default. If you want to restrict access to the Ekwa team only, place it behind Cloudflare Access, HTTP Basic Auth in Nginx/Caddy, or your hosting provider's password protection.

---

## Included Project Structure

- `server.ts`: Express server with Vite dev middleware, static production serving, and Gemini API routes (`/api/generate-blog`, `/api/generate-lead-magnet`, `/api/generate-social-posts`, `/api/generate-social-banner`, `/api/humanize`).
- `src/App.tsx`: Main workspace for audio/transcript input, SEO blog posts, tabs, and local history.
- `src/components/LeadMagnetView.tsx`: Lead magnet builder and viewer (checklists, playbooks, workbooks, cheat sheets, 7-day plans, swipe files).
- `src/components/SocialPostsView.tsx`: Social post campaign builder, Ekwa booking CTA controls, and social banner studio.
- `src/types/content.ts`: Shared TypeScript types and configuration options.
- `src/utils/transcript.ts`: Audio MIME helpers and `.txt`, `.md`, `.srt`, `.vtt` transcript parsing.
- `src/index.css`: Tailwind v4 theme, Markdown formatting, and print-ready PDF styles.
- `Dockerfile` & `.dockerignore`: Container setup for cloud hosts or VPS deployment.
- `HOSTING_GUIDE.md`: This guide.
