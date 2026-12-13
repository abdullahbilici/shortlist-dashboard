# Shortlist

A small shared app for deciding together what to buy. Collect the options, compare them, talk about
them, and keep track of what has been chosen and bought — for equipping an office, a renovation, a
studio or workshop, an event, or any project where several people pick things from many stores.

Everything is organised as **groups → needs → candidates**: a group is an area of the project (a
meeting room, a workshop corner, a stage), a need is something you have to get (a desk, a drill, a
speaker), and candidates are the actual products you are considering for it.

It runs entirely on Cloudflare's free tier (Workers + D1), installs on a phone like an app, and is
protected by a single shared password, so it is meant for a team, a family or a small group.

> The interface is in Turkish and currently calls groups *Oda* ("room"). All code, comments and docs are
> in English. The screenshots use a made-up office setup.

<p>
  <img src="docs/screenshots/dashboard.png" alt="Dashboard: progress, totals and groups" width="100%">
</p>

<p>
  <img src="docs/screenshots/need-list.png" alt="A need with its candidates as a list, sorted by price" width="49%">
  <img src="docs/screenshots/candidate.png" alt="A candidate with status, store link and comments" width="49%">
</p>

<p>
  <img src="docs/screenshots/mobile-dashboard.png" alt="Dashboard on a phone, dark mode" width="24%">
  <img src="docs/screenshots/mobile-need-grid.png" alt="Candidates as a grid on a phone" width="24%">
  <img src="docs/screenshots/mobile-activity.png" alt="Recent updates panel on a phone" width="24%">
  <img src="docs/screenshots/all-candidates.png" alt="All candidates, grouped by group" width="24%">
</p>

## What it does

- **Groups, needs and candidates.** A group (desk area, meeting room, storage…) has needs (desk, chairs,
  shelving…), and every need collects candidates — the actual products you are considering.
- **Paste a link, get the details.** The title, photo and price are read from the store page. Stores
  that block automated requests can be filled in by hand.
- **Needs list.** One screen with every need, room by room, each marked required or optional. A
  plan's missing needs only count the required ones.
- **Add from anywhere.** A new candidate is added from the dashboard and put into one or more needs
  right away, like tags.
- **Photos.** Several per candidate, the first one is the cover. Take or pick photos, or paste one from the clipboard (Cmd/Ctrl+V on a computer, "Paste"
  from the menu on a phone). Photos are shrunk to ~1280 px WebP in the browser before upload
  (typically 50–150 KB) and removed again when nothing uses them.
- **Statuses.** Candidates are *Aday* (considering), *Favori*, *Alındı* (bought) or *Elendi* (ruled
  out). A need follows its candidates automatically: one bought → the need is done.
- **Plans.** A plan is one combination of candidates ("this sofa with that TV"). Its page is built
  need by need: the needs on one side with a check when the plan covers them, the chosen need's
  candidates as cards on the other, one tap to put a candidate in or take it out. Copy a plan and
  swap a few things to compare what each costs. A candidate in any plan reads as *Seçildi* (chosen).
- **One candidate, several needs.** A candidate can be in more than one need (a furniture set: sofa,
  dining table, chairs) and shows up in each of their lists, in each need's own order. In a plan it
  fills all of them. Deleting a need or taking a candidate out of its last need moves it to *Diğer*
  instead of deleting it.
- **Comments per candidate**, with link previews and photos.
- **All candidates** in one place: filter by status, search, sort by price or group, list or grid.
- **Recent updates.** Who added, changed, commented or deleted what, with unread markers.
- **Ordering.** Drag groups, needs and candidates into your own order.
- **Phone friendly.** Bottom sheets you can swipe away, long-press menus, can be installed like an app.
- **Optional starter list.** Pre-fill a fresh install with your own groups and needs so nobody has to
  type them one by one.

## How it is built

| Part | Technology |
| --- | --- |
| Frontend | React 19, Vite, plain CSS, [lucide](https://lucide.dev) icons |
| API | [Hono](https://hono.dev) on a Cloudflare Worker (same Worker serves the static files) |
| Database | Cloudflare D1 (SQLite); photos are stored in D1 as small blobs, so no R2 bucket is needed |
| Auth | One shared password → HMAC-signed, HttpOnly session cookie |

```
worker/          API (index.ts) and link preview parsing (preview.ts)
src/             React app: pages/, components/, api.ts, styles.css
migrations/      D1 schema and the starter list (0003_seed_essentials.sql)
public/          icons and robots.txt
app.config.ts    branding read from VITE_* environment variables
```

## Run it locally

Requirements: Node.js 20 or newer.

```bash
git clone <this repo> shortlist-dashboard
cd shortlist-dashboard
npm install
cp .dev.vars.example .dev.vars        # set APP_PASSWORD for local use
npm run db:migrate:local             # creates the local SQLite database
npm run dev                          # builds the app and serves it on http://localhost:8787
```

`npm run dev` builds the frontend once. While working on the UI, also run `npm run watch` in a second
terminal; the Worker picks up the rebuilt files on the next request.

To try it from a phone on the same Wi‑Fi, run `npx wrangler dev --ip 0.0.0.0` and open
`http://<your-computer's-ip>:8787`.

## Deploy to Cloudflare

You need a (free) Cloudflare account.

1. **Log in** from the project folder:

   ```bash
   npx wrangler login
   ```

2. **Create the database** and copy the `database_id` it prints into `wrangler.jsonc`:

   ```bash
   npx wrangler d1 create shortlist
   ```

3. **Create the tables:**

   ```bash
   npm run db:migrate:remote
   ```

4. **Deploy:**

   ```bash
   npm run deploy
   ```

5. **Set the shared password** everyone will sign in with:

   ```bash
   npx wrangler secret put APP_PASSWORD
   ```

The app is now live on `https://shortlist.<your-account>.workers.dev`.

**Your own domain (optional).** If the domain is on the same Cloudflare account, add a route to
`wrangler.jsonc` and deploy again; Cloudflare creates the DNS record for you:

```jsonc
"routes": [{ "pattern": "shortlist.example.com", "custom_domain": true }]
```

**Updating later:** pull the changes, then run `npm run db:migrate:remote` (if there are new migrations)
and `npm run deploy`.

## Make it yours

Branding is read at build time from environment variables. Copy `.env.example` to `.env`, change what
you like and rebuild:

| Variable | Default | Used for |
| --- | --- | --- |
| `VITE_APP_NAME` | `Liste` | Top bar, browser tab, name under the app icon on a phone |
| `VITE_APP_TAGLINE` | `Alınacakları birlikte seçtiğimiz yer.` | Sign-in screen |
| `VITE_APP_ICON` | `package` | Logo; any group icon key (`package`, `laptop`, `tv`, `desk`, `shirt`…) |
| `VITE_APP_THEME_COLOR` | `#2f5d4e` | Phone status bar colour for the installed app |

The screenshots use `VITE_APP_NAME=Ofis`, `VITE_APP_ICON=laptop`.
The installed app's icon itself is `public/icon.svg` (plus the PNG versions next to it).

**Starter list.** `migrations/0003_starter_list.sql` is empty by default. Add your groups and needs there
(the file shows the format) before the first `db:migrate` and every fresh install starts with them.
Afterwards, groups and needs are managed in the app.

## Using it

- **Add a group** from the dashboard, **add needs** from the group screen (type and press Enter).
- **Add a candidate** on a need: paste the store link and the details fill in. You can also take a
  photo in the shop and type the name and price yourself.
- **Edit in place:** tap a title or note (or its pencil) to change it.
- **Delete or open** anything with a right click or a long press.
- **Reorder** by dragging the grip handle; sorting by price is a menu choice on the candidate list.
- **Install on a phone:** open the site in Safari or Chrome and use *Share* / the browser menu to add it
  to the phone.
  The installed app gets its own back button, since there is no browser bar.
- Everyone types their own display name on first sign-in; it is shown on comments and in the
  recent-updates panel and remembered on that device.

## Good to know

- **Link previews depend on the store.** Some large stores block requests coming from Cloudflare's
  network, so their links will not fill in automatically; enter those by hand.
- **One password for everyone.** There are no individual accounts. Wrong passwords are slowed down, the
  site asks search engines not to index it, and the session cookie is HttpOnly and Secure.
- **Free tier limits.** On Cloudflare's free plan a D1 database can grow to 500 MB and serve millions of
  row reads a day, which is far more than a small group needs; compressed photos are small enough that
  thousands fit.
