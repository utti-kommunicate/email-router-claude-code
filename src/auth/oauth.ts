import { OAuth2Client } from "google-auth-library";
import { Request, Response } from "express";

// Scopes: read Gmail messages + user profile for identity
const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
];

export function createOAuthClient(): OAuth2Client {
  return new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

// Step 1 — redirect user to Google's consent screen
export function handleAuthStart(_req: Request, res: Response): void {
  const client = createOAuthClient();
  const url = client.generateAuthUrl({
    access_type: "offline", // request refresh_token
    scope: SCOPES,
    prompt: "consent",      // force refresh_token even if previously granted
  });
  res.redirect(url);
}

// Step 2 — exchange authorization code for tokens
export async function handleAuthCallback(
  req: Request,
  res: Response
): Promise<void> {
  const { code, error } = req.query;

  if (error || typeof code !== "string") {
    res.status(400).json({ error: error ?? "missing_code" });
    return;
  }

  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  // In production: persist tokens keyed by user ID (DB/KV store)
  // For this demo we store in process memory
  tokenStore.set("default", tokens);

  res.json({ message: "Authenticated", scopes: SCOPES });
}

// Minimal in-process token store — replace with DB in production
type Tokens = Awaited<ReturnType<OAuth2Client["getToken"]>>["tokens"];
export const tokenStore = new Map<string, Tokens>();

export function getAuthenticatedClient(userId = "default"): OAuth2Client | null {
  const tokens = tokenStore.get(userId);
  if (!tokens) return null;

  const client = createOAuthClient();
  client.setCredentials(tokens);

  // Auto-refresh via google-auth-library's built-in token refresh
  client.on("tokens", (refreshed) => {
    tokenStore.set(userId, { ...tokens, ...refreshed });
  });

  return client;
}
