import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { AppNotification, LeadOutcome, LeadSummary } from "@daya/shared";
import { formatVisitTime } from "../../lib/scheduleDisplay";
import { useTheme } from "../../theme/ThemeContext";
import { fontFamily } from "../../theme/tokens";

export const OUTCOME_LABEL: Record<LeadOutcome, string> = {
  REACHED: "Reached",
  NO_ANSWER: "No answer",
  VISITED: "Visited",
  INTERESTED: "Interested",
  NOT_INTERESTED: "Not interested",
};

export function kindLabel(item: Pick<AppNotification, "kind" | "lead">) {
  switch (item.kind) {
    case "SOS":
      return "Emergency";
    case "VISIT_ALERT":
      return "Visit alert";
    case "DUNNING":
      return "Fee due";
    case "INTEREST":
      return "New interest";
    case "INTEREST_TASK":
      return item.lead?.priority ? "Priority task" : "Task";
    case "INTEREST_UPDATE":
      return "Update";
    default:
      return "Notification";
  }
}

// done = green, partial = amber, none = red, idle = grey (not applicable yet)
type Tone = "done" | "partial" | "none" | "idle";

function Dot({ tone }: { tone: Tone }) {
  const { colors } = useTheme();
  const color =
    tone === "done" ? colors.success : tone === "partial" ? "#D97706" : tone === "none" ? colors.danger : "#9AA5B1";
  return (
    <View
      style={[
        styles.dot,
        { backgroundColor: color },
        tone !== "idle" && { shadowColor: color, shadowOpacity: 0.8, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
      ]}
    />
  );
}

function seenSummary(lead: LeadSummary): { tone: Tone; text: string } {
  const total = lead.assignees.length;
  if (!total) return { tone: "idle", text: "Not forwarded yet" };
  const seen = lead.assignees.filter((a) => a.seen_at).length;
  return {
    tone: seen === total ? "done" : seen > 0 ? "partial" : "none",
    text: `Seen by ${seen} of ${total}`,
  };
}

function communicatedSummary(lead: LeadSummary): { tone: Tone; text: string } {
  if (lead.communicated) {
    const who = lead.communicated_by_name ? ` by ${lead.communicated_by_name}` : "";
    return { tone: "done", text: `Communicated${who}${lead.outcome ? ` · ${OUTCOME_LABEL[lead.outcome]}` : ""}` };
  }
  if (lead.outcome === "NO_ANSWER") return { tone: "partial", text: "Tried, no answer" };
  return { tone: "none", text: "Not communicated" };
}

function pickedSummary(lead: LeadSummary): { tone: Tone; text: string } {
  if (lead.owner_name) return { tone: "done", text: `Picked by ${lead.owner_name}` };
  if (lead.assignees.length) return { tone: "none", text: "Nobody has picked this up" };
  return { tone: "idle", text: "Not picked up" };
}

// Who has seen it. Hover on web, tap on phones.
function SeenList({ lead }: { lead: LeadSummary }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.popover, { borderColor: colors.line, backgroundColor: colors.white }]}>
      {lead.assignees.map((person) => (
        <Text key={person.user_id} style={[styles.popLine, { color: person.seen_at ? colors.success : colors.inkMuted }]}>
          {person.seen_at ? "✓✓ " : "✓ "}
          {person.name}
          {person.is_owner ? " (handling)" : ""}
          {person.seen_at ? ` · seen ${formatVisitTime(person.seen_at)}` : " · not seen yet"}
        </Text>
      ))}
    </View>
  );
}

export function LeadStatus({ lead, variant = "compact" }: { lead: LeadSummary; variant?: "compact" | "full" }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(variant === "full");
  const seen = seenSummary(lead);
  const picked = pickedSummary(lead);
  const comm = communicatedSummary(lead);
  const joined: { tone: Tone; text: string } = lead.joined
    ? { tone: "done", text: lead.joined_by_name ? `Joined as member · ${lead.joined_by_name}` : "Joined as member" }
    : { tone: "none", text: "Not joined" };

  const rows = [picked, comm, joined];
  const canExpand = lead.assignees.length > 0;

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${seen.text}. Show who has seen it.`}
        disabled={!canExpand}
        onPress={(event) => {
          event?.stopPropagation?.();
          setOpen((value) => !value);
        }}
        onHoverIn={() => canExpand && setOpen(true)}
        onHoverOut={() => variant === "compact" && setOpen(false)}
        style={styles.row}
      >
        <Dot tone={seen.tone} />
        <Text style={[styles.text, { color: colors.ink }]}>{seen.text}</Text>
        {canExpand ? <Text style={[styles.hint, { color: colors.inkMuted }]}>{open ? "▲" : "▼"}</Text> : null}
      </Pressable>
      {open && canExpand ? <SeenList lead={lead} /> : null}

      <View style={variant === "compact" ? styles.inline : styles.stack}>
        {rows.map((row) => (
          <View key={row.text} style={styles.row}>
            <Dot tone={row.tone} />
            <Text style={[styles.text, { color: colors.ink }]}>{row.text}</Text>
          </View>
        ))}
      </View>
      {lead.outcome_note ? (
        <Text style={[styles.note, { color: colors.inkMuted }]}>Note: {lead.outcome_note}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  inline: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 4 },
  stack: { gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  text: { fontFamily, fontSize: 14, fontWeight: "600", flexShrink: 1 },
  hint: { fontFamily, fontSize: 11 },
  note: { fontFamily, fontSize: 14, lineHeight: 20 },
  popover: { borderWidth: 1, borderRadius: 4, padding: 10, gap: 4 },
  popLine: { fontFamily, fontSize: 14, lineHeight: 20 },
});
