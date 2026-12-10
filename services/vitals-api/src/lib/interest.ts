import type { CreateInterestRequest } from "@daya/shared";
import { randomUUID } from "node:crypto";
import { pool } from "./mysql";

export interface InterestRequestRecord extends CreateInterestRequest {
  interest_id: string;
}

export async function ensureInterestTable(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS interest_requests (
      interest_id VARCHAR(64) PRIMARY KEY,
      registrant_name VARCHAR(100) NOT NULL,
      phone_number VARCHAR(24) NOT NULL,
      email VARCHAR(160) NULL,
      address VARCHAR(300) NOT NULL,
      recipient_name VARCHAR(100) NOT NULL,
      relation VARCHAR(60) NOT NULL,
      comments VARCHAR(1000) NULL,
      status ENUM('NEW', 'CONTACTED', 'CLOSED') NOT NULL DEFAULT 'NEW',
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_interest_created (created_at)
    )
  `);
  // The existing notifications table only allows SOS / VISIT_ALERT / DUNNING. Safe to re-run.
  await pool.query(`
    ALTER TABLE user_notifications
    MODIFY kind ENUM('SOS', 'VISIT_ALERT', 'DUNNING', 'INTEREST', 'INTEREST_TASK', 'INTEREST_UPDATE') NOT NULL
  `);
}

export async function insertInterestRequest(input: CreateInterestRequest): Promise<InterestRequestRecord> {
  const interest_id = `int-${randomUUID().slice(0, 8)}`;
  await pool.query(
    `INSERT INTO interest_requests
       (interest_id, registrant_name, phone_number, email, address, recipient_name, relation, comments)
     VALUES
       (:interest_id, :registrant_name, :phone_number, :email, :address, :recipient_name, :relation, :comments)`,
    {
      interest_id,
      registrant_name: input.registrant_name,
      phone_number: input.phone_number,
      email: input.email ?? null,
      address: input.address,
      recipient_name: input.recipient_name,
      relation: input.relation,
      comments: input.comments ?? null,
    },
  );
  return { interest_id, ...input };
}