import type { APIGatewayProxyEvent, APIGatewayProxyHandler } from "aws-lambda";
import type { RespondLeadRequest } from "@daya/shared";
import { requireUser } from "../lib/auth";
import { handleError, HttpError, json, parseBody } from "../lib/http";
import { respondLead } from "../lib/leads";

async function handle(event: APIGatewayProxyEvent) {
  const user = await requireUser(event, ["WORKER", "ADMIN"]);
  const interestId = event.pathParameters?.interestId;
  if (!interestId) {
    throw new HttpError(400, "interestId is required.");
  }
  const body = parseBody<RespondLeadRequest>(event.body);
  return json(200, await respondLead(user, interestId, body));
}

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    return await handle(event);
  } catch (error) {
    return handleError(error);
  }
};
