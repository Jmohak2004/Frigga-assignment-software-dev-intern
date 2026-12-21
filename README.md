# Lapse

Lapse tracks the things that quietly expire and take production down with them: TLS certificates,
domains, API keys and licences. It shows what needs renewing first, keeps a history of every
renewal, and can check the certificate a host is actually serving.

**The problem.** These items are renewed once or twice a year, by whoever remembers, from a
spreadsheet nobody opens. The failure is always the same: an outage on a day nobody was expecting
one. There is also a subtler version, where the certificate was renewed but never deployed, and the
spreadsheet says everything is fine.

![A 90-second walkthrough: sign in, filter, check a live certificate, renew, resolve a conflict between two tabs, and validation](docs/demo/lapse-demo.gif)

**Demo video:** [screen recording on Google Drive](https://drive.google.com/file/d/16yQLxS7BGO0_NW14Oi_uo1_wAUJ9EKHN/view?usp=sharing).
The animation above is a shorter captioned walkthrough of the same app, also available
[as MP4](docs/demo/lapse-demo.mp4).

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
checked, the port is always 443, and lookups are rate limited per user. One 5-second budget covers
the DNS lookup and the connection, so a slow nameserver cannot hold a request open. Expired
certificates are accepted on purpose, because those are the ones worth reporting.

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
- **Certificate tests** start real TLS servers: valid, expired, unresponsive, unreachable on the
  first address, and issued by several organisations. DNS that hangs or fails is simulated.
- **Component tests** render the whole React app against a fake API to cover error and retry
  paths, pagination and double submits.

To check that the tests can actually fail, I broke key rules on purpose: dropping the version from
the update query, the user from the item query, the boundary of _due_, the private-address check, and
the pagination controls. A test failed every time.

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
- **Accepted risks in the certificate check**, from the Code0 review below. Its answers differ for
  a name that resolves to a private address and for one that does not exist, so a signed-in user
  could learn which internal names the server's DNS knows. Its errors also differ for a closed and a
  filtered port 443 on public hosts. Both are low risk behind sign-in and a rate limit of 60 per 15
  minutes. In a cloud network with IPv6, an internal host with a public IPv6 address would pass the
  address check: a deployment there should also block outbound traffic to its own ranges.
- **Rate limits are kept in memory**, so each server process counts separately.
- **Search scans the user's own items** rather than using a text index. This suits hundreds of items,
  not hundreds of thousands.

## AI development experience

I used [Code0 (CodeZero)](https://marketplace.visualstudio.com/items?itemName=frigga.code0) in VS
Code with Claude Code as its provider. It indexes the repository first, so I used it where that
context pays off: tracing a flow across files, finding untested code and reviewing one module in
depth. I did not accept its output as given. Every claim it made about the code was checked
against the code, and every change it made was run and tested before it was committed.

| #   | Task                                                            | How Code0 helped                                                                                                                                                                                | What I verified myself                                                                                                                                                                                                                                | Outcome                                                                                                                                                                                                                              |
| --- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Understanding:** trace a renewal end to end                   | Followed the request from the React form through the route, validation and service to the atomic `findOneAndUpdate`, and explained why only the version filter, not the earlier check, decides. | Its file and line references match the code. The concurrency test (three identical renewals give `201, 409, 409` and one history entry) and the two-tab browser test both pass.                                                                       | Confirmed the design. It also pointed out that the client's double-submit guard depended on React re-rendering in time, which led to task 4.                                                                                         |
| 2   | **Testing:** cover untested interface code                      | Given the two untested areas (pagination and the failed-lookup message), it read the components and the existing tests, then wrote 8 tests in the same style.                                   | Its summary said 9 tests; the diff has 8. It had not checked that the tests can fail, so I broke the code five ways (page kept after a filter change, Previous and Next always enabled, controls always shown, generic error shown). Each was caught. | [Committed](client/test/app.test.jsx) after review. Component tests went from 14 to 22.                                                                                                                                              |
| 3   | **Debugging and security:** review `server/src/certificates`    | Ran a security reviewer and a bug hunter on the module, then reproduced their findings with scripts. It reported 4 bugs and 3 risks, and listed what it checked and found sound.                | I reproduced all four bugs before changing anything. After the fix I ran it against real hosts and found that my first version made DNS fail when several checks ran at once, so I allowed one retry inside the time budget.                          | Fixed: DNS had no time limit, only the first address was tried, a multi-organisation issuer came back as a list, and every DNS error said "not found". The three risks are documented under [Known limitations](#known-limitations). |
| 4   | **Refactoring:** make the submit guard independent of rendering | Suggested keeping the in-flight flag in a ref (from task 1).                                                                                                                                    | A double-click test passes with the ref. It also passes without it, because React disables the button in time, so this is a safeguard rather than a fix for an observed bug.                                                                          | [`useSubmit`](client/src/lib/useSubmit.js) now ignores a second submit at once. The server's version check remains the real guarantee.                                                                                               |

**What worked well:** the review in task 3 was the most useful. It reproduced each finding
instead of only describing it, and said plainly which one it had reasoned about but not run.

**Where it needed checking:** it miscounted its own tests, it did not run mutation checks unless
asked, and a fix that looked right in isolation broke under concurrent use. Tests and running the
real thing caught all three.
