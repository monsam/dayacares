import type { CreateInterestRequest, CreateInterestSubmission, InterestRecipient } from "@daya/shared";
import type { APIGatewayProxyEvent, APIGatewayProxyHandler } from "aws-lambda";
import { handleError, HttpError, json, parseBody } from "../lib/http";
import { insertInterestRequest } from "../lib/interest";
import { notifyInterestSubmitted } from "../lib/notifications";

// Public endpoint, so a light spam brake: 5 submissions per IP per hour (in memory).
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const MAX_PEOPLE = 5;
const recent = new Map<string, number[]>();

function throttle(event: APIGatewayProxyEvent) {
  const ip = (event.headers?.["x-forwarded-for"] ?? "local").split(",")[0].trim();
  const now = Date.now();
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) {
    throw new HttpError(429, "Too many requests. Please try again later.");
  }
  hits.push(now);
  recent.set(ip, hits);
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

async function handle(event: APIGatewayProxyEvent) {
  throttle(event);
  // Accepts the new shape (recipients list) and the older single-person shape.
  const raw = parseBody<Partial<CreateInterestSubmission> & Partial<CreateInterestRequest>>(event.body);
  const rawPeople: Partial<InterestRecipient>[] =
    Array.isArray(raw.recipients) && raw.recipients.length
      ? raw.recipients
      : [{ recipient_name: raw.recipient_name, relation: raw.relation }];
  if (rawPeople.length > MAX_PEOPLE) {
    throw new HttpError(400, `You can add up to ${MAX_PEOPLE} people at a time.`);
  }

  const shared = {
    registrant_name: text(raw.registrant_name, 100),
    phone_number: text(raw.phone_number, 24),
    email: text(raw.email, 160) || undefined,
    address: text(raw.address, 300),
    comments: text(raw.comments, 500) || undefined,
  };
  const people = rawPeople.map((person) => ({
    recipient_name: text(person?.recipient_name, 100),
    relation: text(person?.relation, 60),
  }));

  if (!shared.registrant_name || !shared.address) {
    throw new HttpError(400, "Please fill in all required fields.");
  }
  if (people.some((person) => !person.recipient_name || !person.relation)) {
    throw new HttpError(400, "Please enter a name and relation for every person.");
  }
  const digits = shared.phone_number.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) {
    throw new HttpError(400, "Enter a valid phone number.");
  }
  if (shared.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shared.email)) {
    throw new HttpError(400, "Enter a valid email address.");
  }

  // One interest record (and one admin notification) per person, so each can be added as a member on its own.
  const ids: string[] = [];
  for (const person of people) {
    const record = await insertInterestRequest({ ...shared, ...person });
    ids.push(record.interest_id);
    try {
      await notifyInterestSubmitted(record);
    } catch (error) {
      console.error("Could not create interest notifications", error);
    }
  }
  return json(201, { interest_id: ids[0], interest_ids: ids });
}

export const handler: APIGatewayProxyHandler = async (event) => {
  try {
    return await handle(event);
  } catch (error) {
    return handleError(error);
  }
};