import { EmailJob } from "./queue";

export interface RouteRule {
  domain: string;           // e.g. "github.com"
  destination: string;      // e.g. "engineering-team@company.com"
  tag?: string;             // optional label attached to the routed message
}

// Route table — load from DB/config file in production
const ROUTE_TABLE: RouteRule[] = [
  { domain: "github.com",    destination: "engineering@company.com",  tag: "github" },
  { domain: "stripe.com",    destination: "billing@company.com",      tag: "billing" },
  { domain: "support.com",   destination: "support@company.com",      tag: "support" },
  // Catch-all: empty string matches any domain not covered above
  { domain: "",              destination: "inbox@company.com" },
];

export interface RoutingDecision {
  destination: string;
  tag: string | undefined;
  matched: "exact" | "catchall";
}

export function resolveRoute(job: EmailJob): RoutingDecision {
  const exact = ROUTE_TABLE.find(
    (r) => r.domain !== "" && r.domain === job.senderDomain
  );

  if (exact) {
    return { destination: exact.destination, tag: exact.tag, matched: "exact" };
  }

  const catchall = ROUTE_TABLE.find((r) => r.domain === "")!;
  return { destination: catchall.destination, tag: catchall.tag, matched: "catchall" };
}

// Deliver = whatever action you take after routing.
// Replace the console.log with an API call, DB write, or forwarding request.
export async function deliverEmail(
  job: EmailJob,
  decision: RoutingDecision
): Promise<void> {
  console.log(
    `[router] message=${job.messageId} from=${job.from}` +
    ` → ${decision.destination} [${decision.matched}]` +
    (decision.tag ? ` tag=${decision.tag}` : "")
  );

  // TODO: forward via Gmail API, write to DB, call webhook, etc.
}
