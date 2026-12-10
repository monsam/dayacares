import type { APIGatewayProxyEvent, APIGatewayProxyHandler } from "aws-lambda";
import type { ForwardLeadRequest } from "@daya/shared";
import { requireUser } from "../lib/auth";
import { handleError, HttpError, json, parseBody } from "../lib/http";
import { forwardLead } from "../lib/leads";

async function handle(event: APIGatewayProxyEvent) {
  const user = await requireUser(event, ["ADMIN"]);
  const interestId = event.pathParameters?.interestId;
  if (!interestId) {
    throw new HttpError(400, "interestId is required.");
  }
  const body = parseBody<ForwardLeadRequest>(event.body);
  return json(200, await forwardLead(user, interestId, body));
}

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    return await handle(event);
  } catch (error) {
    return handleError(error);
  }
};
