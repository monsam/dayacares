import type { SessionUser } from "@daya/shared";

export const DEMO_PASSWORD = "Daya@2026";

export const DEMO_ACCOUNTS = [
  { username: "priya@caregiver", role: "WORKER" as const, name: "Priya Sen" },
  { username: "arjun@carefamily", role: "FAMILY" as const, name: "Arjun Banerjee" },
  { username: "anjali@carefocus", role: "CUSTOMER" as const, name: "Anjali Banerjee" },
  { username: "manager@admin", role: "ADMIN" as const, name: "Center Manager" },
] as const;

export type DemoAccount = SessionUser;
