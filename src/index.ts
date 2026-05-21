import "dotenv/config";
import express from "express";
import { handleAuthStart, handleAuthCallback } from "./auth/oauth";
import { handleIngest, handleGmailWebhook } from "./email/ingestion";
import { emailQueue } from "./email/queue";
import { resolveRoute, deliverEmail } from "./email/router";

const app = express();
app.use(express.json());

// ── OAuth 2.0 ────────────────────────────────────────────────────────────────
// Step 1: redirect user to Google consent screen
app.get("/auth/start", handleAuthStart);

// Step 2: Google redirects back here with ?code=
app.get("/auth/callback", handleAuthCallback);

// ── Email ingestion ──────────────────────────────────────────────────────────
// Manual poll trigger (useful for dev / cron)
app.post("/ingest", handleIngest);

// Gmail Pub/Sub push webhook (production path)
app.post("/webhook/gmail", handleGmailWebhook);

// ── Queue worker ─────────────────────────────────────────────────────────────
// Register the handler that processes every job popped from the queue.
// This runs in the same process; move to a worker thread or separate service
// if you need horizontal scale.
emailQueue.consume(async (job) => {
  const decision = resolveRoute(job);
  await deliverEmail(job, decision);
});

// ── Health check ─────────────────────────────────────────────────────────────
app.get("/health", (_req, res) => {
  res.json({ status: "ok", queueDepth: emailQueue.size() });
});

const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, () => {
  console.log(`Email routing service listening on http://localhost:${PORT}`);
  console.log(`  OAuth start:  GET  /auth/start`);
  console.log(`  Ingest poll:  POST /ingest`);
  console.log(`  Gmail push:   POST /webhook/gmail`);
});
