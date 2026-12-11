import type { APIGatewayProxyEvent, APIGatewayProxyHandler } from "aws-lambda";
import { requireUser } from "../lib/auth";
import { handleError, HttpError, json } from "../lib/http";
import { getLeadDetail } from "../lib/leads";

async function handle(event: APIGatewayProxyEvent) {
  const user = await requireUser(event, ["WORKER", "ADMIN"]);
  const interestId = event.pathParameters?.interestId;
  if (!interestId) {
    throw new HttpError(400, "interestId is required.");
  }
  return json(200, await getLeadDetail(user, interestId));
}

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    return await handle(event);
  } catch (error) {
    return handleError(error);
  }
};
