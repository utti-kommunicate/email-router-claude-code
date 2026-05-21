# email-router-claude-code

A lightweight email routing service built with Node.js/TypeScript. Authenticates via Google OAuth 2.0, ingests mail from the Gmail API, routes messages by sender domain, and processes them through an in-memory queue.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                       Express Server                            │
│                                                                 │
│  GET /auth/start ──────► Google OAuth Consent Screen           │
│  GET /auth/callback ◄── Google redirects with ?code=           │
│                │                                                │
│                └── exchange code → tokens → tokenStore         │
│                                                                 │
│  POST /ingest ──────────────────────────┐                      │
│  POST /webhook/gmail (Pub/Sub push) ────┤                      │
│                                         ▼                      │
│                              Gmail API (gmail.readonly)        │
│                                         │                      │
│                              parse From header                 │
│                              extract senderDomain              │
│                                         │                      │
│                                   EmailQueue                   │
│                                    (FIFO)                      │
│                                         │                      │
│                                    worker loop                 │
│                                         │                      │
│                                   resolveRoute()               │
│                              ┌──────────┴──────────┐          │
│                         exact match            catch-all       │
│                    (domain in table)       (empty domain "")   │
│                              └──────────┬──────────┘          │
│                                   deliverEmail()               │
│                         (log / forward / DB write)             │
└─────────────────────────────────────────────────────────────────┘
```

## Project Structure

```
src/
├── index.ts              # Express app + worker registration
├── auth/
│   └── oauth.ts          # Google OAuth 2.0 flow & token management
└── email/
    ├── ingestion.ts      # Gmail API polling + Pub/Sub webhook handler
    ├── queue.ts          # In-memory FIFO queue
    └── router.ts         # Domain-based route table + delivery
```

## Prerequisites

- Node.js 18+
- A [Google Cloud project](https://console.cloud.google.com/) with the **Gmail API** enabled
- OAuth 2.0 credentials (Web application type) from the Google Cloud Console

## Setup

**1. Clone and install**

```bash
git clone https://github.com/utti-kommunicate/email-router-claude-code.git
cd email-router-claude-code
npm install
```

**2. Configure environment**

```bash
cp .env.example .env
```

Fill in `.env`:

```env
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/callback
SESSION_SECRET=replace-with-random-secret
PORT=3000
```

> In the Google Cloud Console, add `http://localhost:3000/auth/callback` as an authorised redirect URI for your OAuth client.

**3. Run**

```bash
npm run dev
```

## OAuth 2.0 Flow

```
Browser           App Server           Google
   │                  │                   │
   │  GET /auth/start │                   │
   │─────────────────►│                   │
   │                  │  generateAuthUrl  │
   │                  │──────────────────►│
   │◄─────────────────│  redirect 302     │
   │                  │                   │
   │  [user consents] │                   │
   │                  │◄──────────────────│  ?code=AUTH_CODE
   │  GET /auth/callback                  │
   │─────────────────►│                   │
   │                  │  getToken(code)   │
   │                  │──────────────────►│
   │                  │◄──────────────────│  { access_token, refresh_token }
   │◄─────────────────│  200 Authenticated│
```

1. Visit `http://localhost:3000/auth/start` in your browser
2. Approve the Google consent screen
3. Tokens are stored and the app can now access Gmail on your behalf

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/auth/start` | Redirects to Google consent screen |
| `GET` | `/auth/callback` | Handles OAuth code exchange |
| `POST` | `/ingest` | Manually poll Gmail for unread messages |
| `POST` | `/webhook/gmail` | Receive Gmail Pub/Sub push notifications |
| `GET` | `/health` | Health check + current queue depth |

## Routing Rules

Rules live in `src/email/router.ts`. Edit the `ROUTE_TABLE` array to add or change routes:

```ts
const ROUTE_TABLE: RouteRule[] = [
  { domain: "github.com",  destination: "engineering@company.com", tag: "github"  },
  { domain: "stripe.com",  destination: "billing@company.com",     tag: "billing" },
  { domain: "",            destination: "inbox@company.com" },  // catch-all
];
```

- Exact domain match is checked first
- The `domain: ""` entry is the catch-all for anything unmatched
- `tag` is optional metadata attached to each routed message

## Production Swap-outs

| This demo | Production replacement |
|-----------|----------------------|
| `tokenStore` (Map) | Redis / Postgres keyed by user ID |
| `emailQueue` (in-memory) | BullMQ + Redis (retries, priorities, persistence) |
| `deliverEmail` (console.log) | Gmail forward, webhook POST, DB insert |
| `POST /ingest` (manual poll) | Gmail Pub/Sub push → `/webhook/gmail` |
| Single process worker | Separate worker service / Cloud Run job |

## License

MIT
