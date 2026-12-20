# Lapse

Lapse tracks the things that quietly expire and take production down with them: TLS certificates,
domains, API keys and licences. It shows what needs renewing first, keeps a history of every
renewal, and can check the certificate a host is actually serving.

**The problem.** These items are renewed once or twice a year, by whoever remembers, from a
spreadsheet nobody opens. The failure is always the same: an outage on a day nobody was expecting
one. There is also a subtler version, where the certificate was renewed but never deployed, and the
spreadsheet says everything is fine.

![The renewals list, soonest expiry first](docs/screenshots/renewals.png)

## Try it in one minute

You need Node.js 20.19 or later. You do not need MongoDB: the demo starts a temporary one, which is
downloaded on the first run.

```bash
git clone https://github.com/Jmohak2004/Frigga-assignment-software-dev-intern.git
cd Frigga-assignment-software-dev-intern
npm install
npm run demo
```

Open <http://localhost:4000> and sign in with `demo@example.com` / `demo-password`. Open
**Expired certificate example** and press **Check live certificate** to see the app catch a bad one.

## Features

- **Accounts.** Each user sees only their own items.
- **Items.** Name, type, environment, hostname, owner, notes, expiry date and notice period.
- **Status worked out from today's date.** _Expired_, _Due_ (inside the notice period) or _OK_.
- **Find things quickly.** Filter by status, type and environment, search, sort and page. Filters
  live in the URL, so a view can be bookmarked.
- **Renewals.** Recording one moves the expiry date forward and adds it to the item's history.
- **Live certificate check.** Reads the certificate a public host is serving, fills in its expiry
  date, and warns if it is untrusted or older than the record.
- **Safe with two tabs or a double click.** A stale form cannot overwrite newer data.
- Works on phones, with a keyboard, and in dark mode.

<p>
  <img src="docs/screenshots/item.png" alt="An item with a live certificate check" width="560" />
  <img src="docs/screenshots/renewals-phone-dark.png" alt="The list on a phone, dark mode" width="240" />
</p>

## Technologies

| Part     | Used                                                                        |
| -------- | --------------------------------------------------------------------------- |
| Database | MongoDB, Mongoose                                                           |
| API      | Node.js, Express 5, Zod (validation), JSON Web Tokens, bcrypt, Helmet       |
| Frontend | React 19, React Router, Vite, plain CSS                                     |
| Testing  | Vitest, Supertest, Testing Library, Playwright, a real MongoDB for each run |
| Tooling  | npm workspaces, ESLint, Prettier, GitHub Actions                            |

## Architecture

```mermaid
flowchart LR
  B[React app] -->|JSON + session cookie| R[Routes<br/>validate input]
  R --> S[Services<br/>business rules]
  S --> M[(MongoDB)]
  S -->|TLS handshake, port 443| H[Public host]
```

```text
server/
  src/
    auth/           accounts and sessions
    items/          items, status rules, renewals
    certificates/   live certificate check and its network guard
    middleware/     error handler, rate limiter
    lib/            dates, validation, HTTP errors
    app.js          builds the Express app (used by the tests)
    start.js        connects to MongoDB and opens the port
  scripts/demo.js   demo mode
  test/             API and unit tests
client/
  src/
    auth/  items/   one folder per feature
    components/     shared interface pieces
    lib/            API client and data hooks
e2e/                browser tests
```

Routes validate input and shape responses. Services hold the rules and know nothing about HTTP
requests. In development Vite proxies `/api` to Express; in production Express serves the built
client. Both are one origin, so no CORS setup is needed.

### API

| Method and path                  | Purpose                                                                |
| -------------------------------- | ---------------------------------------------------------------------- |
| `POST /api/auth/register`        | Create an account and sign in                                          |
| `POST /api/auth/login`           | Sign in                                                                |
| `POST /api/auth/logout`          | Sign out                                                               |
| `GET /api/auth/me`               | The signed-in user                                                     |
| `GET /api/items`                 | List: `status`, `type`, `environment`, `q`, `sort`, `page`, `pageSize` |
| `POST /api/items`                | Create                                                                 |
| `GET /api/items/:id`             | One item with its history                                              |
| `PUT /api/items/:id`             | Replace its fields. Needs the current `version`                        |
| `POST /api/items/:id/renewals`   | Record a renewal. Needs the current `version`                          |
| `DELETE /api/items/:id`          | Delete                                                                 |
| `POST /api/certificates/lookups` | Read the live certificate of a `hostname`                              |
| `GET /api/health`                | 200 if the database is reachable, 503 if not                           |

Every error has the same shape. `fields` appears when particular inputs are at fault:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some fields need attention.",
    "fields": { "expiresOn": "Enter a valid date." }
  }
}
```

### Design decisions

**Status is calculated, not stored.** A saved status would be wrong the next morning without a
nightly job. The only derived value stored is `renewBy` (expiry minus notice), which lets MongoDB
filter due items directly. The rule exists twice, as JavaScript and as a query, and
[a test](server/test/status.test.js) checks that both agree at every boundary.

**Expiry is a calendar day, not a moment.** Dates travel as `YYYY-MM-DD` and are stored as midnight
UTC, so a time zone cannot move them by a day.

**Writes check a version.** Edits and renewals include the version the user was looking at. It is
part of the MongoDB query, so checking and writing are one atomic step. If the item has changed, the
API answers 409 and the interface offers a reload.

**Renewals are embedded in the item.** They are always read with it and there are only a few per
year. It also means a renewal changes one document, so no transaction is needed.

**The certificate check is treated as an attack surface.** It makes the server connect to a hostname
a user typed, which could be used to probe a private network. So IP addresses are refused, every
address the name resolves to must be public, the connection goes to the exact address that was
checked, the port is always 443, and lookups are rate limited per user. Expired certificates are
accepted on purpose, because those are the ones worth reporting.

**Sessions are JWTs in an `httpOnly`, `SameSite=Lax` cookie.** Page scripts cannot read them, and
other sites cannot send them with state-changing requests.

## Setup

For development with data that persists, you need MongoDB. Use your own, or start one with Docker:

```bash
docker compose up -d
```

Then configure the server:

```bash
npm install
cp server/.env.example server/.env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Paste the generated value after `JWT_SECRET=` in `server/.env`.

| Variable        | Default  | Meaning                                             |
| --------------- | -------- | --------------------------------------------------- |
| `MONGODB_URI`   | required | Connection string                                   |
| `JWT_SECRET`    | required | Signs sessions. At least 32 characters              |
| `PORT`          | 4000     | Port the API listens on                             |
| `SESSION_DAYS`  | 7        | How long a sign-in lasts                            |
| `COOKIE_SECURE` | false    | Set to `true` when serving over HTTPS               |
| `TRUST_PROXY`   | 0        | Number of reverse proxies in front, for rate limits |

The server refuses to start, and says why, if any of these are invalid.

## Running

| Command                          | What it does                                                    |
| -------------------------------- | --------------------------------------------------------------- |
| `npm run demo`                   | Sample data on a temporary database, at <http://localhost:4000> |
| `npm run dev`                    | API and client with live reload, at <http://localhost:5173>     |
| `npm run build` then `npm start` | Production build served by Express, at <http://localhost:4000>  |
| `npm test`                       | API and component tests                                         |
| `npm run test:e2e`               | Browser tests                                                   |
| `npm run lint`                   | ESLint and Prettier                                             |

Before the first `npm run test:e2e`, run `npx playwright install chromium-headless-shell`.

## Testing

- **API tests** run against a real MongoDB, not mocks. They cover validation, access between users,
  simultaneous sign-ups and renewals, forged sessions and rate limits.
- **Certificate tests** start real TLS servers with valid, expired and unresponsive behaviour.
- **Component tests** render the whole React app against a fake API to cover error and retry paths.
- **Browser tests** run the production build at desktop and phone sizes through the full life of an
  item, a conflict between two tabs, sign-in redirects and layout overflow.

## Known limitations

- **No reminders.** You have to open the app to see what is due. Email or Slack alerts are the most
  useful next step.
- **No teams.** An item belongs to one account, and `owner` is only a label.
- **Signing out clears the cookie but does not revoke the token.** A stolen copy would work until it
  expires. Fixing this needs a session store.
- **No email verification or password reset.**
- **"Today" is the UTC date.** Near midnight, status can change a few hours before or after the local
  date does.
- **Certificate checks run on request only**, on port 443, and not for hosts on private networks.
- **Rate limits are kept in memory**, so each server process counts separately.
- **Search scans the user's own items** rather than using a text index. This suits hundreds of items,
  not hundreds of thousands.

## AI development experience

<!--
  Before submitting, replace this section with your own account of using Code0 (CodeZero).
  Write down only what you actually did.
-->

_To be completed._

| Task | How Code0 helped | What I verified myself | Outcome |
| ---- | ---------------- | ---------------------- | ------- |
|      |                  |                        |         |
