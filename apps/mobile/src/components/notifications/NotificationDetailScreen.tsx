import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { getLeadDetail, getNotification, markNotificationRead } from "../../api/notifications";
import { useAuth } from "../../auth/AuthContext";
import { formatVisitTime } from "../../lib/scheduleDisplay";
import { useTheme } from "../../theme/ThemeContext";
import { fontFamily, type } from "../../theme/tokens";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { FORM_MAX, PageShell } from "../../ui/Page";
import { CallButton, LeadCaregiverPanel, LeadForwardPanel } from "./LeadActions";
import { kindLabel, LeadStatus } from "./LeadStatus";

const EVENT_LABEL: Record<string, string> = {
  FORWARDED: "Forwarded",
  REASSIGNED: "Reassigned",
  PICKED: "Picked up",
  OUTCOME: "Update",
  JOINED: "Joined",
};

export function NotificationDetailScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session, ready } = useAuth();
  const { notificationId } = useLocalSearchParams<{ notificationId: string }>();
  const id = notificationId ?? "";

  useEffect(() => {
    if (ready && !session) {
      router.replace("/");
    }
  }, [ready, session, router]);

  const query = useQuery({
    queryKey: ["notification", id],
    queryFn: () => getNotification(id),
    enabled: Boolean(session && id),
    retry: 1,
  });

  const markRead = useMutation({
    mutationFn: () => markNotificationRead(id),
    onSuccess: async (item) => {
      queryClient.setQueryData(["notification", id], item);
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  useEffect(() => {
    if (!id || !query.data || query.data.read_at) return;
    markRead.mutate();
    // Mark once when the notification first loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, query.data?.notification_id, query.data?.read_at]);

  const item = query.data;
  const lead = item?.lead;
  const isAdmin = session?.role === "ADMIN";
  const isWorker = session?.role === "WORKER";
  const detail = useQuery({
    queryKey: ["lead", lead?.interest_id],
    queryFn: () => getLeadDetail(lead?.interest_id ?? ""),
    enabled: Boolean(lead && (isAdmin || isWorker)),
    retry: false,
  });
  const openHref =
    item?.related_type === "VISIT" && item.related_id
      ? `/visits/${item.related_id}`
      : item?.kind === "SOS" && session?.role === "ADMIN"
        ? "/admin/emergencies"
        : undefined;

  return (
    <PageShell title="Notification" backTo="/notifications" backLabel="Notifications" maxWidth={FORM_MAX}>
      {query.isLoading ? <Text style={[styles.meta, { color: colors.inkMuted }]}>Loading notification…</Text> : null}
      {query.isError || !id ? (
        <Text style={[styles.meta, { color: colors.danger }]}>This notification is not available.</Text>
      ) : null}

      {item ? (
        <Card style={styles.card}>
          <Text style={[styles.kicker, { color: item.kind === "SOS" ? colors.danger : colors.warning }]}>
            {kindLabel(item)}
            {lead?.priority ? " · PRIORITY" : ""} · {formatVisitTime(item.created_at)}
          </Text>
          <Text style={[styles.title, { color: colors.ink }]}>{item.title}</Text>
          <Text style={[styles.body, { color: colors.ink }]}>{item.body}</Text>
          <Text style={[styles.meta, { color: colors.inkMuted }]}>
            {item.read_at || markRead.isSuccess ? "Marked read" : "Unread"}
          </Text>
          {openHref ? (
            <Button
              label={item.kind === "SOS" ? "Open emergencies" : "Open this visit"}
              onPress={() => router.push(openHref)}
            />
          ) : null}
        </Card>
      ) : null}

      {item && lead && (isAdmin || isWorker) ? (
        <>
          <Card style={styles.card}>
            <Text style={[styles.heading, { color: colors.ink }]}>Status</Text>
            <LeadStatus lead={lead} variant="full" />
            {isWorker || isAdmin ? <CallButton phone={lead.phone_number} /> : null}
            {isAdmin && !lead.joined ? (
              <Button
                label="Add as member"
                variant="secondary"
                onPress={() => router.push(`/admin/register?interestId=${lead.interest_id}`)}
              />
            ) : null}
          </Card>

          {isAdmin ? (
            <Card style={styles.card}>
              <LeadForwardPanel key={`${lead.interest_id}-${lead.assignees.length}`} lead={lead} />
            </Card>
          ) : null}
          {isWorker && session && item.kind !== "INTEREST_UPDATE" ? (
            <Card style={styles.card}>
              <LeadCaregiverPanel lead={lead} userId={session.user_id} />
            </Card>
          ) : null}

          {detail.data?.events.length ? (
            <Card style={styles.card}>
              <Text style={[styles.heading, { color: colors.ink }]}>History</Text>
              <View style={styles.events}>
                {detail.data.events.slice(0, 10).map((event) => (
                  <Text key={event.event_id} style={[styles.meta, { color: colors.ink }]}>
                    {EVENT_LABEL[event.event_type] ?? event.event_type}
                    {event.actor_name ? ` · ${event.actor_name}` : ""}
                    {event.detail ? ` · ${event.detail}` : ""}
                    <Text style={{ color: colors.inkMuted }}> · {new Date(event.created_at).toLocaleString()}</Text>
                  </Text>
                ))}
              </View>
            </Card>
          ) : null}
        </>
      ) : null}
    </PageShell>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  kicker: { fontFamily, fontSize: 14, fontWeight: "700" },
  title: { fontFamily, fontSize: 24, fontWeight: "800" },
  heading: { fontFamily, fontSize: 18, fontWeight: "800" },
  events: { gap: 8 },
  body: { fontFamily, fontSize: type.body, lineHeight: 26 },
  meta: { fontFamily, fontSize: 16, lineHeight: 22 },
});
