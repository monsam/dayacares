import type { APIGatewayProxyEvent, APIGatewayProxyHandler } from "aws-lambda";
import { requireUser } from "../lib/auth";
import { handleError, json } from "../lib/http";
import type { NotificationFilter, NotificationKind } from "@daya/shared";
import { NOTIFICATION_KINDS } from "@daya/shared";
import { listNotificationsForUser } from "../lib/notifications";

const FILTERS: NotificationFilter[] = [
  "unread", "read", "leads", "communicated", "not_communicated", "joined", "not_joined", "picked", "unpicked", "priority", "mine",
];

async function handle(event: APIGatewayProxyEvent) {
  const user = await requireUser(event);
  const query = event.queryStringParameters ?? {};
  const filters = (query.filter ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item): item is NotificationFilter => FILTERS.includes(item as NotificationFilter));
  const kind = NOTIFICATION_KINDS.includes(query.kind as NotificationKind) ? (query.kind as NotificationKind) : undefined;
  return json(
    200,
    await listNotificationsForUser(user.user_id, {
      filters,
      kind,
      q: query.q,
      sort: query.sort === "oldest" ? "oldest" : query.sort === "latest" ? "latest" : undefined,
      limit: query.limit ? Number(query.limit) : undefined,
    }),
  );
}

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    return await handle(event);
  } catch (error) {
    return handleError(error);
  }
};
