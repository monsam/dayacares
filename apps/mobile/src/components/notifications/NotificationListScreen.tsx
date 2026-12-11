import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { NotificationFilter } from "@daya/shared";
import { listNotifications } from "../../api/notifications";
import { useAuth } from "../../auth/AuthContext";
import { formatVisitTime } from "../../lib/scheduleDisplay";
import { useTheme } from "../../theme/ThemeContext";
import { fontFamily, type } from "../../theme/tokens";
import { Card } from "../../ui/Card";
import { Chip } from "../../ui/Chip";
import { CardGrid, PageShell } from "../../ui/Page";
import { TextField } from "../../ui/TextField";
import { kindLabel, LeadStatus } from "./LeadStatus";

// Choosing one of a pair switches the other off.
const OPPOSITE: Partial<Record<NotificationFilter, NotificationFilter>> = {
  unread: "read",
  read: "unread",
  communicated: "not_communicated",
  not_communicated: "communicated",
  joined: "not_joined",
  not_joined: "joined",
  picked: "unpicked",
  unpicked: "picked",
};

const READ_CHIPS: { key: NotificationFilter; label: string }[] = [
  { key: "unread", label: "Unread" },
  { key: "read", label: "Read" },
];

const LEAD_CHIPS: { key: NotificationFilter; label: string; workerOnly?: boolean }[] = [
  { key: "not_communicated", label: "Not communicated" },
  { key: "communicated", label: "Communicated" },
  { key: "not_joined", label: "Not joined" },
  { key: "joined", label: "Joined" },
  { key: "unpicked", label: "Not picked up" },
  { key: "picked", label: "Picked up" },
  { key: "priority", label: "Priority" },
  { key: "mine", label: "Mine", workerOnly: true },
];

export function NotificationListScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { session, ready } = useAuth();
  const [filters, setFilters] = useState<NotificationFilter[]>([]);
  const [sort, setSort] = useState<"latest" | "oldest" | undefined>();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    if (ready && !session) {
      router.replace("/");
    }
  }, [ready, session, router]);

  // Wait for a short pause in typing before asking the server.
  useEffect(() => {
    const timer = setTimeout(() => setQ(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const isStaff = session?.role === "ADMIN" || session?.role === "WORKER";

  const query = useQuery({
    queryKey: ["notifications", filters, sort, q],
    queryFn: () => listNotifications({ filters, sort, q }),
    enabled: Boolean(session),
    retry: 1,
  });

  const toggleFilter = (key: NotificationFilter) =>
    setFilters((current) => {
      if (current.includes(key)) return current.filter((item) => item !== key);
      const opposite = OPPOSITE[key];
      return [...current.filter((item) => item !== opposite), key];
    });

  const filtering = filters.length > 0 || Boolean(q.trim());
  const items = query.data?.notifications ?? [];
  const unread = query.data?.unread_count ?? 0;

  return (
    <PageShell
      title="Notifications"
      backTo="/home"
      backLabel="Home"
      lead={
        <Text style={[styles.lead, { color: colors.inkMuted }]}>
          {unread ? `${unread} unread. ` : "All caught up. "}
          {isStaff
            ? "Alerts, interested people and follow-up tasks."
            : "SOS alerts and urgent visit flags for people linked to this login."}
        </Text>
      }
    >
      {isStaff ? (
        <View style={styles.filters}>
          <TextField
            label="Search"
            value={search}
            onChangeText={setSearch}
            placeholder="Name, phone or text"
          />
          <View style={styles.chips}>
            <Chip label="All" selected={!filtering && !sort} onPress={() => { setFilters([]); setSort(undefined); setSearch(""); }} />
            {READ_CHIPS.map((chip) => (
              <Chip key={chip.key} label={chip.label} selected={filters.includes(chip.key)} onPress={() => toggleFilter(chip.key)} />
            ))}
            <Chip label="Latest first" selected={sort === "latest"} onPress={() => setSort(sort === "latest" ? undefined : "latest")} />
            <Chip label="Oldest first" selected={sort === "oldest"} onPress={() => setSort(sort === "oldest" ? undefined : "oldest")} />
          </View>
          <View style={styles.chips}>
            {LEAD_CHIPS.filter((chip) => !chip.workerOnly || session?.role === "WORKER").map((chip) => (
              <Chip key={chip.key} label={chip.label} selected={filters.includes(chip.key)} onPress={() => toggleFilter(chip.key)} />
            ))}
          </View>
        </View>
      ) : null}

      {query.isLoading ? <Text style={[styles.meta, { color: colors.inkMuted }]}>Loading notifications…</Text> : null}
      {query.isError ? (
        <Text style={[styles.meta, { color: colors.danger }]}>Could not load notifications. Try again in a moment.</Text>
      ) : null}
      {!query.isLoading && !items.length ? (
        <Text style={[styles.meta, { color: colors.inkMuted }]}>
          {filtering ? "Nothing matches these filters." : "No notifications yet."}
        </Text>
      ) : null}

      <CardGrid>
        {items.map((item) => (
          <Pressable
            key={item.notification_id}
            onPress={() => router.push(`/notifications/${item.notification_id}`)}
            accessibilityRole="button"
            accessibilityLabel={item.title}
          >
            <Card style={styles.card}>
              <Text style={[styles.kicker, { color: item.read_at ? colors.inkMuted : colors.danger }]}>
                {item.read_at ? "Read" : "Unread"} · {kindLabel(item)}
                {item.lead?.priority ? " · PRIORITY" : ""} · {formatVisitTime(item.created_at)}
              </Text>
              <Text style={[styles.title, { color: colors.ink }]}>{item.title}</Text>
              <Text style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={3}>
                {item.body}
              </Text>
              {item.lead && isStaff && item.kind !== "INTEREST_UPDATE" ? <LeadStatus lead={item.lead} /> : null}
            </Card>
          </Pressable>
        ))}
      </CardGrid>
    </PageShell>
  );
}

const styles = StyleSheet.create({
  lead: { fontFamily, fontSize: type.body, lineHeight: 26 },
  filters: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { gap: 8 },
  kicker: { fontFamily, fontSize: 14, fontWeight: "700" },
  title: { fontFamily, fontSize: 20, fontWeight: "800" },
  meta: { fontFamily, fontSize: 16, lineHeight: 22 },
});
