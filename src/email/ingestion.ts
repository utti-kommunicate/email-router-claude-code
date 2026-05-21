import { google } from "googleapis";
import { Request, Response } from "express";
import { getAuthenticatedClient } from "../auth/oauth";
import { emailQueue, EmailJob } from "./queue";
import crypto from "crypto";

// Extract domain from "Name <user@domain.com>" or "user@domain.com"
function parseSenderDomain(from: string): string {
  const match = from.match(/@([\w.-]+)/);
  return match ? match[1].toLowerCase() : "unknown";
}

function decodeHeader(encoded: string | null | undefined): string {
  return encoded ?? "";
}

// Pull unread messages from Gmail and enqueue them for routing.
// In production: replace polling with Gmail push notifications
// (Pub/Sub webhook) so you don't burn API quota.
export async function pollAndEnqueue(userId = "default"): Promise<number> {
  const client = getAuthenticatedClient(userId);
  if (!client) throw new Error("No authenticated client for user: " + userId);

  const gmail = google.gmail({ version: "v1", auth: client });

  const listRes = await gmail.users.messages.list({
    userId: "me",
    q: "is:unread",
    maxResults: 50,
  });

  const messages = listRes.data.messages ?? [];

  for (const { id } of messages) {
    if (!id) continue;

    const msgRes = await gmail.users.messages.get({
      userId: "me",
      id,
      format: "metadata",
      metadataHeaders: ["From", "Subject", "Date"],
    });

    const headers = msgRes.data.payload?.headers ?? [];
    const get = (name: string) =>
      decodeHeader(headers.find((h) => h.name === name)?.value);

    const from    = get("From");
    const subject = get("Subject");

    const job: EmailJob = {
      id:           crypto.randomUUID(),
      messageId:    id,
      from,
      senderDomain: parseSenderDomain(from),
      subject,
      receivedAt:   new Date(),
    };

    emailQueue.enqueue(job);
  }

  return messages.length;
}

// POST /ingest — manual trigger endpoint (or call from a cron/pub-sub push)
export async function handleIngest(req: Request, res: Response): Promise<void> {
  const userId = (req.query.userId as string) ?? "default";

  try {
    const count = await pollAndEnqueue(userId);
    res.json({ queued: count, queueDepth: emailQueue.size() });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
}

// POST /webhook/gmail — receive Gmail Pub/Sub push notifications
// Gmail sends a base64-encoded notification; we decode and trigger a targeted poll.
export async function handleGmailWebhook(req: Request, res: Response): Promise<void> {
  const { message } = req.body ?? {};

  if (!message?.data) {
    res.sendStatus(400);
    return;
  }

  // Acknowledge immediately — Gmail will retry if we 5xx
  res.sendStatus(204);

  try {
    const decoded = JSON.parse(
      Buffer.from(message.data, "base64").toString("utf-8")
    );
    const userId = decoded.emailAddress ?? "default";
    await pollAndEnqueue(userId);
  } catch (err) {
    console.error("[webhook] processing failed:", err);
  }
}
