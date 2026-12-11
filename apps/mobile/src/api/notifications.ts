import type {
  AppNotification,
  ForwardLeadRequest,
  LeadDetailResponse,
  LeadSummary,
  ListNotificationsResponse,
  NotificationFilter,
  NotificationKind,
  RespondLeadRequest,
} from "@daya/shared";
import { api } from "./client";

export interface NotificationQuery {
  filters?: NotificationFilter[];
  q?: string;
  kind?: NotificationKind;
  sort?: "latest" | "oldest";
}

export async function listNotifications(query: NotificationQuery = {}): Promise<ListNotificationsResponse> {
  const params: Record<string, string> = {};
  if (query.filters?.length) params.filter = query.filters.join(",");
  if (query.q?.trim()) params.q = query.q.trim();
  if (query.kind) params.kind = query.kind;
  if (query.sort) params.sort = query.sort;
  const { data } = await api.get<ListNotificationsResponse>("/notifications", { params });
  return data;
}

export async function getNotification(notificationId: string): Promise<AppNotification> {
  const { data } = await api.get<AppNotification>(`/notifications/${notificationId}`);
  return data;
}

export async function markNotificationRead(notificationId: string): Promise<AppNotification> {
  const { data } = await api.patch<AppNotification>(`/notifications/${notificationId}`, { read: true });
  return data;
}

// --- Interested leads: forward, pick up, report back ---

export async function getLeadDetail(interestId: string): Promise<LeadDetailResponse> {
  const { data } = await api.get<LeadDetailResponse>(`/interest/${interestId}`);
  return data;
}

export async function forwardLead(interestId: string, body: ForwardLeadRequest): Promise<LeadSummary> {
  const { data } = await api.post<LeadSummary>(`/interest/${interestId}/forward`, body);
  return data;
}

export async function pickLead(interestId: string): Promise<LeadSummary> {
  const { data } = await api.post<LeadSummary>(`/interest/${interestId}/pick`);
  return data;
}

export async function respondLead(interestId: string, body: RespondLeadRequest): Promise<LeadSummary> {
  const { data } = await api.post<LeadSummary>(`/interest/${interestId}/respond`, body);
  return data;
}
