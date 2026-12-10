import type {
  CareRecipientRegistration,
  ForwardLeadRequest,
  LeadAssignee,
  InterestRequestDetail,
  LeadDetailResponse,
  LeadEvent,
  LeadOutcome,
  LeadSummary,
  RespondLeadRequest,
  UserRole,
} from "@daya/shared";
import { LEAD_OUTCOMES } from "@daya/shared";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { HttpError } from "./http";
import { pool } from "./mysql";

// Who is acting. Kept small on purpose so this file does not depend on db.ts.
export interface LeadActor {
  user_id: string;
  full_name: string;
  role: UserRole;
}

const OUTCOME_LABEL: Record<LeadOutcome, string> = {
  REACHED: "Reached",
  NO_ANSWER: "No answer",
  VISITED: "Visited",
  INTERESTED: "Interested",
  NOT_INTERESTED: "Not interested",
};

function iso(value: Date | string | null | undefined): string | undefined {
  if (!value) return undefined;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mysqlNow(): string {
  return new Date().toISOString().slice(0, 23).replace("T", " ");
}

function last10(value?: string | null): string {
  return (value ?? "").replace(/\D/g, "").slice(-10);
}

async function hasColumn(table: string, column: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND COLUMN_NAME = :column`,
    { table, column },
  );
  return rows.length > 0;
}

async function addColumn(column: string, definition: string) {
  if (await hasColumn("interest_requests", column)) return;
  await pool.query(`ALTER TABLE interest_requests ADD COLUMN ${column} ${definition}`);
}

// Safe to run on every start. Needs interest_requests and user_notifications to exist already.
export async function ensureLeadWorkflow(): Promise<void> {
  await addColumn("priority", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("forwarded_by", "VARCHAR(64) NULL");
  await addColumn("forwarded_at", "DATETIME(3) NULL");
  await addColumn("owner_id", "VARCHAR(64) NULL");
  await addColumn("picked_at", "DATETIME(3) NULL");
  await addColumn("outcome", "ENUM('REACHED','NO_ANSWER','VISITED','INTERESTED','NOT_INTERESTED') NULL");
  await addColumn("outcome_note", "VARCHAR(1000) NULL");
  await addColumn("outcome_at", "DATETIME(3) NULL");
  await addColumn("outcome_by", "VARCHAR(64) NULL");
  await addColumn("communicated_by", "VARCHAR(64) NULL");
  await addColumn("communicated_at", "DATETIME(3) NULL");
  await addColumn("joined_by", "VARCHAR(64) NULL");
  await addColumn("joined_at", "DATETIME(3) NULL");
  await addColumn("joined_customer_id", "VARCHAR(64) NULL");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS interest_assignments (
      interest_id VARCHAR(64) NOT NULL,
      caregiver_id VARCHAR(64) NOT NULL,
      assigned_by VARCHAR(64) NULL,
      assigned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (interest_id, caregiver_id),
      INDEX idx_assign_caregiver (caregiver_id)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS interest_events (
      event_id BIGINT AUTO_INCREMENT PRIMARY KEY,
      interest_id VARCHAR(64) NOT NULL,
      actor_id VARCHAR(64) NULL,
      event_type VARCHAR(24) NOT NULL,
      detail VARCHAR(1000) NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      INDEX idx_events_interest (interest_id, event_id)
    )
  `);
  await pool.query(`
    ALTER TABLE user_notifications
    MODIFY kind ENUM('SOS','VISIT_ALERT','DUNNING','INTEREST','INTEREST_TASK','INTEREST_UPDATE') NOT NULL
  `);
}

async function logEvent(interestId: string, actorId: string | null, type: string, detail?: string) {
  await pool.query(
    `INSERT INTO interest_events (interest_id, actor_id, event_type, detail)
     VALUES (:interestId, :actorId, :type, :detail)`,
    { interestId, actorId, type, detail: detail ? detail.slice(0, 1000) : null },
  );
}

async function adminIds(): Promise<string[]> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT user_id FROM users WHERE role = 'ADMIN'");
  return rows.map((row) => String(row.user_id));
}

// A one-off alert (reply from a caregiver, joined, ...). Unique id per call so each shows up in the list.
async function pushUpdate(userIds: string[], interestId: string, title: string, body: string) {
  const unique = [...new Set(userIds)];
  await Promise.all(
    unique.map((userId) =>
      pool.query(
        `INSERT INTO user_notifications
           (notification_id, user_id, kind, title, body, related_type, related_id, created_at)
         VALUES (:id, :userId, 'INTEREST_UPDATE', :title, :body, 'INTEREST', :interestId, :createdAt)`,
        {
          id: `n-INTEREST_UPDATE-${interestId}-${userId}-${Date.now().toString(36)}`.slice(0, 128),
          userId,
          title: title.slice(0, 160),
          body: body.slice(0, 500),
          interestId,
          createdAt: mysqlNow(),
        },
      ),
    ),
  );
}

// The task for a caregiver. One row per caregiver and lead; sending it again makes it unread again.
async function pushTask(userId: string, interestId: string, title: string, body: string) {
  await pool.query(
    `INSERT INTO user_notifications
       (notification_id, user_id, kind, title, body, related_type, related_id, created_at)
     VALUES (:id, :userId, 'INTEREST_TASK', :title, :body, 'INTEREST', :interestId, :createdAt)
     ON DUPLICATE KEY UPDATE
       title = VALUES(title), body = VALUES(body), read_at = NULL, created_at = VALUES(created_at)`,
    {
      id: `n-INTEREST_TASK-${interestId}-${userId}`.slice(0, 128),
      userId,
      title: title.slice(0, 160),
      body: body.slice(0, 500),
      interestId,
      createdAt: mysqlNow(),
    },
  );
}

interface LeadRow extends RowDataPacket {
  interest_id: string;
  registrant_name: string;
  phone_number: string;
  email: string | null;
  address: string;
  recipient_name: string;
  relation: string;
  comments: string | null;
  created_at: Date | string;
  priority: number;
  forwarded_at: Date | string | null;
  owner_id: string | null;
  picked_at: Date | string | null;
  outcome: LeadOutcome | null;
  outcome_note: string | null;
  communicated_at: Date | string | null;
  joined_at: Date | string | null;
  owner_name: string | null;
  communicated_by_name: string | null;
  joined_by_name: string | null;
}

export async function getLeadSummaries(ids: string[]): Promise<Map<string, LeadSummary>> {
  const result = new Map<string, LeadSummary>();
  const unique = [...new Set(ids)];
  if (!unique.length) return result;

  const [rows] = await pool.query<LeadRow[]>(
    `SELECT ir.*, ow.full_name AS owner_name, cb.full_name AS communicated_by_name, jb.full_name AS joined_by_name
     FROM interest_requests ir
     LEFT JOIN users ow ON ow.user_id = ir.owner_id
     LEFT JOIN users cb ON cb.user_id = ir.communicated_by
     LEFT JOIN users jb ON jb.user_id = ir.joined_by
     WHERE ir.interest_id IN (:ids)`,
    { ids: unique },
  );
  const [assignRows] = await pool.query<RowDataPacket[]>(
    `SELECT a.interest_id, a.caregiver_id, u.full_name, n.read_at
     FROM interest_assignments a
     JOIN users u ON u.user_id = a.caregiver_id
     LEFT JOIN user_notifications n
       ON n.kind = 'INTEREST_TASK' AND n.related_id = a.interest_id AND n.user_id = a.caregiver_id
     WHERE a.interest_id IN (:ids)
     ORDER BY u.full_name`,
    { ids: unique },
  );

  for (const row of rows) {
    const assignees: LeadAssignee[] = assignRows
      .filter((item) => item.interest_id === row.interest_id)
      .map((item) => ({
        user_id: String(item.caregiver_id),
        name: String(item.full_name),
        seen_at: iso(item.read_at),
        is_owner: item.caregiver_id === row.owner_id,
      }));
    result.set(row.interest_id, {
      interest_id: row.interest_id,
      registrant_name: row.registrant_name,
      phone_number: row.phone_number,
      recipient_name: row.recipient_name,
      priority: Boolean(row.priority),
      forwarded_at: iso(row.forwarded_at),
      owner_id: row.owner_id ?? undefined,
      owner_name: row.owner_name ?? undefined,
      picked_at: iso(row.picked_at),
      outcome: row.outcome ?? undefined,
      outcome_note: row.outcome_note ?? undefined,
      communicated: Boolean(row.communicated_at),
      communicated_by_name: row.communicated_by_name ?? undefined,
      communicated_at: iso(row.communicated_at),
      joined: Boolean(row.joined_at),
      joined_by_name: row.joined_by_name ?? undefined,
      joined_at: iso(row.joined_at),
      assignees,
    });
  }
  return result;
}

async function loadLeadRow(interestId: string): Promise<LeadRow> {
  const [rows] = await pool.query<LeadRow[]>(
    `SELECT ir.*, NULL AS owner_name, NULL AS communicated_by_name, NULL AS joined_by_name
     FROM interest_requests ir WHERE ir.interest_id = :interestId LIMIT 1`,
    { interestId },
  );
  if (!rows[0]) throw new HttpError(404, "This interest request was not found.");
  return rows[0];
}

function taskBody(lead: LeadRow, note?: string): string {
  return [
    note ? `Admin: ${note}` : undefined,
    `${lead.registrant_name} · ${lead.phone_number}`,
    `For: ${lead.recipient_name} (${lead.relation})`,
    `Address: ${lead.address}`,
    lead.comments ? `Their note: ${lead.comments}` : undefined,
    "To do: call, answer their questions, visit if interested, ask for feedback if not.",
  ]
    .filter(Boolean)
    .join("\n");
}

// Admin: send a lead to some caregivers or to all. replace=true is "reassign".
export async function forwardLead(admin: LeadActor, interestId: string, body: ForwardLeadRequest): Promise<LeadSummary> {
  const lead = await loadLeadRow(interestId);

  let caregiverIds: string[];
  if (body.all) {
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT user_id FROM users WHERE role = 'WORKER' AND account_status = 'ACTIVE'",
    );
    caregiverIds = rows.map((row) => String(row.user_id));
  } else {
    const wanted = [...new Set((body.caregiver_ids ?? []).filter((id) => typeof id === "string" && id))];
    if (!wanted.length) throw new HttpError(400, "Choose at least one caregiver, or send to all.");
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT user_id FROM users WHERE role = 'WORKER' AND account_status = 'ACTIVE' AND user_id IN (:wanted)",
      { wanted },
    );
    caregiverIds = rows.map((row) => String(row.user_id));
  }
  if (!caregiverIds.length) throw new HttpError(400, "No active caregivers to send this to.");

  const note = body.note?.trim().slice(0, 200) || undefined;
  // Not sent = keep what it was; a plain "forward to more people" should not drop an earlier priority flag.
  const priority = body.priority === undefined ? Boolean(lead.priority) : Boolean(body.priority);
  const replace = Boolean(body.replace);

  const [existingRows] = await pool.query<RowDataPacket[]>(
    "SELECT caregiver_id FROM interest_assignments WHERE interest_id = :interestId",
    { interestId },
  );
  const existing = new Set(existingRows.map((row) => String(row.caregiver_id)));

  if (replace) {
    const dropped = [...existing].filter((id) => !caregiverIds.includes(id));
    if (dropped.length) {
      await pool.query("DELETE FROM interest_assignments WHERE interest_id = :interestId AND caregiver_id IN (:dropped)", {
        interestId,
        dropped,
      });
      await pool.query(
        "DELETE FROM user_notifications WHERE kind = 'INTEREST_TASK' AND related_id = :interestId AND user_id IN (:dropped)",
        { interestId, dropped },
      );
    }
    await pool.query("UPDATE interest_requests SET owner_id = NULL, picked_at = NULL WHERE interest_id = :interestId", {
      interestId,
    });
  }

  const now = mysqlNow();
  for (const caregiverId of caregiverIds) {
    await pool.query(
      `INSERT INTO interest_assignments (interest_id, caregiver_id, assigned_by, assigned_at)
       VALUES (:interestId, :caregiverId, :adminId, :now)
       ON DUPLICATE KEY UPDATE assigned_by = VALUES(assigned_by), assigned_at = VALUES(assigned_at)`,
      { interestId, caregiverId, adminId: admin.user_id, now },
    );
  }
  await pool.query(
    "UPDATE interest_requests SET priority = :priority, forwarded_by = :adminId, forwarded_at = :now WHERE interest_id = :interestId",
    { priority: priority ? 1 : 0, adminId: admin.user_id, now, interestId },
  );

  const title = `${priority ? "Priority task" : "Task"}: follow up with ${lead.registrant_name}`;
  const text = taskBody(lead, note);
  for (const caregiverId of caregiverIds) {
    // Someone already holding the task is only pinged again for a priority push or a reassign.
    if (existing.has(caregiverId) && body.priority !== true && !replace) continue;
    await pushTask(caregiverId, interestId, title, text);
  }

  await logEvent(
    interestId,
    admin.user_id,
    replace ? "REASSIGNED" : "FORWARDED",
    `${body.all ? "All caregivers" : `${caregiverIds.length} caregiver(s)`}${priority ? " · priority" : ""}${note ? ` · ${note}` : ""}`,
  );
  return (await getLeadSummaries([interestId])).get(interestId)!;
}

// Caregiver: "I'll handle this". First one wins.
export async function pickLead(user: LeadActor, interestId: string): Promise<LeadSummary> {
  if (user.role !== "WORKER") throw new HttpError(403, "Only a caregiver can pick up a task.");
  await loadLeadRow(interestId);
  const [assigned] = await pool.query<RowDataPacket[]>(
    "SELECT 1 AS ok FROM interest_assignments WHERE interest_id = :interestId AND caregiver_id = :userId LIMIT 1",
    { interestId, userId: user.user_id },
  );
  if (!assigned.length) throw new HttpError(403, "This task was not sent to you.");

  const now = mysqlNow();
  const [updated] = await pool.query<ResultSetHeader>(
    `UPDATE interest_requests SET owner_id = :userId, picked_at = COALESCE(picked_at, :now)
     WHERE interest_id = :interestId AND (owner_id IS NULL OR owner_id = :userId)`,
    { userId: user.user_id, now, interestId },
  );
  const current = (await getLeadSummaries([interestId])).get(interestId)!;
  if (current.owner_id !== user.user_id) {
    throw new HttpError(409, `${current.owner_name ?? "Another caregiver"} has already picked this task.`);
  }

  await pool.query(
    `UPDATE user_notifications SET read_at = COALESCE(read_at, :now)
     WHERE kind = 'INTEREST_TASK' AND related_id = :interestId AND user_id = :userId`,
    { now, interestId, userId: user.user_id },
  );
  if (updated.affectedRows > 0) {
    await logEvent(interestId, user.user_id, "PICKED");
    await pushUpdate(
      await adminIds(),
      interestId,
      `${user.full_name} picked up ${current.registrant_name}`,
      `${user.full_name} is handling the follow-up for ${current.recipient_name}.`,
    );
  }
  return current;
}

// Caregiver who owns the task (or an admin) reports what happened.
export async function respondLead(user: LeadActor, interestId: string, body: RespondLeadRequest): Promise<LeadSummary> {
  const lead = await loadLeadRow(interestId);
  if (user.role === "WORKER" && lead.owner_id !== user.user_id) {
    throw new HttpError(403, "Pick this task first. Only the caregiver who picked it can report on it.");
  }
  if (user.role !== "WORKER" && user.role !== "ADMIN") {
    throw new HttpError(403, "You cannot update this task.");
  }
  if (!LEAD_OUTCOMES.includes(body.outcome)) {
    throw new HttpError(400, `Outcome must be one of: ${LEAD_OUTCOMES.join(", ")}.`);
  }
  const note = body.note?.trim().slice(0, 1000) || undefined;
  if (body.outcome === "NOT_INTERESTED" && !note) {
    throw new HttpError(400, "Please add their feedback before marking Not interested.");
  }

  const now = mysqlNow();
  const nextStatus = body.outcome === "NOT_INTERESTED" ? "CLOSED" : body.outcome === "NO_ANSWER" ? null : "CONTACTED";

  await pool.query(
    `UPDATE interest_requests SET
       outcome = :outcome, outcome_note = :note, outcome_at = :now, outcome_by = :userId,
       communicated_by = ${body.outcome === "NO_ANSWER" ? "communicated_by" : ":userId"},
       communicated_at = ${body.outcome === "NO_ANSWER" ? "communicated_at" : ":now"},
       status = COALESCE(:status, status)
     WHERE interest_id = :interestId`,
    { outcome: body.outcome, note: note ?? null, now, userId: user.user_id, status: nextStatus, interestId },
  );

  await logEvent(interestId, user.user_id, "OUTCOME", `${OUTCOME_LABEL[body.outcome]}${note ? ` · ${note}` : ""}`);
  await pushUpdate(
    await adminIds(),
    interestId,
    `${user.full_name}: ${OUTCOME_LABEL[body.outcome]} · ${lead.registrant_name}`,
    note ?? `Update for ${lead.recipient_name}.`,
  );
  return (await getLeadSummaries([interestId])).get(interestId)!;
}

export async function getLeadDetail(user: LeadActor, interestId: string): Promise<LeadDetailResponse> {
  const row = await loadLeadRow(interestId);
  const interest: InterestRequestDetail = {
    interest_id: row.interest_id,
    registrant_name: row.registrant_name,
    phone_number: row.phone_number,
    email: row.email ?? undefined,
    address: row.address,
    recipient_name: row.recipient_name,
    relation: row.relation,
    comments: row.comments ?? undefined,
    created_at: iso(row.created_at) ?? new Date().toISOString(),
  };
  if (user.role === "WORKER") {
    const [assigned] = await pool.query<RowDataPacket[]>(
      "SELECT 1 AS ok FROM interest_assignments WHERE interest_id = :interestId AND caregiver_id = :userId LIMIT 1",
      { interestId, userId: user.user_id },
    );
    if (!assigned.length) throw new HttpError(403, "This task was not sent to you.");
  }
  const lead = (await getLeadSummaries([interestId])).get(interestId)!;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT e.event_id, e.event_type, e.detail, e.created_at, u.full_name AS actor_name
     FROM interest_events e LEFT JOIN users u ON u.user_id = e.actor_id
     WHERE e.interest_id = :interestId ORDER BY e.event_id DESC LIMIT 100`,
    { interestId },
  );
  const events: LeadEvent[] = rows.map((row) => ({
    event_id: Number(row.event_id),
    event_type: row.event_type,
    actor_name: row.actor_name ?? undefined,
    detail: row.detail ?? undefined,
    created_at: iso(row.created_at) ?? new Date().toISOString(),
  }));
  return { interest, lead, events };
}

// Called after the admin registers a Care Recipient. Marks the matching lead as joined.
// Match: the explicit interest_id if the form sent one, otherwise same recipient name + a phone number in common.
export async function markLeadsJoinedForRegistration(
  registration: CareRecipientRegistration,
  customerId: string,
  actorId?: string,
): Promise<number> {
  let candidates: LeadRow[] = [];
  if (registration.interest_id) {
    const [rows] = await pool.query<LeadRow[]>(
      `SELECT ir.*, NULL AS owner_name, NULL AS communicated_by_name, NULL AS joined_by_name
       FROM interest_requests ir WHERE ir.interest_id = :id AND ir.joined_at IS NULL`,
      { id: registration.interest_id },
    );
    candidates = rows;
  } else {
    const phones = new Set(
      [registration.recipient.mobile, registration.recipient.alternate_mobile, registration.family_updates.mobile]
        .map(last10)
        .filter((value) => value.length === 10),
    );
    if (!phones.size) return 0;
    const [rows] = await pool.query<LeadRow[]>(
      `SELECT ir.*, NULL AS owner_name, NULL AS communicated_by_name, NULL AS joined_by_name
       FROM interest_requests ir
       WHERE ir.joined_at IS NULL AND LOWER(TRIM(ir.recipient_name)) = :name`,
      { name: registration.recipient.full_name.trim().toLowerCase() },
    );
    candidates = rows.filter((row) => phones.has(last10(row.phone_number)));
  }

  const now = mysqlNow();
  for (const lead of candidates) {
    await pool.query(
      `UPDATE interest_requests
       SET joined_at = :now, joined_by = :actorId, joined_customer_id = :customerId, status = 'CLOSED'
       WHERE interest_id = :id`,
      { now, actorId: actorId ?? null, customerId, id: lead.interest_id },
    );
    await logEvent(lead.interest_id, actorId ?? null, "JOINED", "Registered as a member");
    await pushUpdate(
      [...(await adminIds()), ...(lead.owner_id ? [lead.owner_id] : [])],
      lead.interest_id,
      `${lead.recipient_name} joined as a member`,
      `The interest from ${lead.registrant_name} is now a registered Care Recipient.`,
    );
  }
  return candidates.length;
}
