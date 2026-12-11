import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";
import { LEAD_OUTCOMES, type LeadOutcome, type LeadSummary } from "@daya/shared";
import { forwardLead, pickLead, respondLead } from "../../api/notifications";
import { listWorkers } from "../../api/customers";
import { apiErrorMessage } from "../../lib/scheduleDisplay";
import { useTheme } from "../../theme/ThemeContext";
import { fontFamily } from "../../theme/tokens";
import { Button } from "../../ui/Button";
import { Chip } from "../../ui/Chip";
import { TextField } from "../../ui/TextField";
import { OUTCOME_LABEL } from "./LeadStatus";

function useRefreshLead(interestId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      queryClient.invalidateQueries({ queryKey: ["notification"] }),
      queryClient.invalidateQueries({ queryKey: ["lead", interestId] }),
    ]);
  };
}

export function CallButton({ phone }: { phone: string }) {
  const digits = phone.replace(/[^\d+]/g, "");
  if (!digits) return null;
  return (
    <Button
      label={`Call ${phone}`}
      variant="secondary"
      onPress={() => {
        const url = `tel:${digits}`;
        if (Platform.OS === "web") window.location.href = url;
        else void Linking.openURL(url);
      }}
    />
  );
}

// Admin: send the lead to caregivers, or reassign it.
export function LeadForwardPanel({ lead }: { lead: LeadSummary }) {
  const { colors } = useTheme();
  const refresh = useRefreshLead(lead.interest_id);
  const hasAssignees = lead.assignees.length > 0;
  const workers = useQuery({ queryKey: ["workers"], queryFn: listWorkers });
  const [all, setAll] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [priority, setPriority] = useState(lead.priority);
  const [replace, setReplace] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);

  const send = useMutation({
    mutationFn: () =>
      forwardLead(lead.interest_id, {
        all,
        caregiver_ids: all ? undefined : selected,
        priority,
        replace,
        note: note.trim() || undefined,
      }),
    onSuccess: async () => {
      setError(undefined);
      setSent(true);
      setNote("");
      await refresh();
    },
    onError: (err) => {
      setSent(false);
      setError(apiErrorMessage(err, "Could not send this to caregivers."));
    },
  });

  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const submit = () => {
    if (!all && !selected.length) {
      setError("Choose at least one caregiver, or send to all.");
      return;
    }
    setSent(false);
    send.mutate();
  };

  return (
    <View style={styles.panel}>
      <Text style={[styles.heading, { color: colors.ink }]}>
        {hasAssignees ? "Send again or reassign" : "Forward to caregivers"}
      </Text>
      {hasAssignees ? (
        <View style={styles.chips}>
          <Chip label="Add to current caregivers" selected={!replace} onPress={() => setReplace(false)} />
          <Chip label="Reassign (replace them)" selected={replace} onPress={() => setReplace(true)} />
        </View>
      ) : null}
      <View style={styles.chips}>
        <Chip label="All caregivers" selected={all} onPress={() => setAll((value) => !value)} />
        <Chip label="Priority" selected={priority} onPress={() => setPriority((value) => !value)} />
      </View>
      {!all ? (
        <View style={styles.chips}>
          {(workers.data ?? []).map((worker) => (
            <Chip
              key={worker.user_id}
              label={worker.name}
              selected={selected.includes(worker.user_id)}
              onPress={() => toggle(worker.user_id)}
            />
          ))}
          {workers.isLoading ? <Text style={[styles.meta, { color: colors.inkMuted }]}>Loading caregivers…</Text> : null}
        </View>
      ) : null}
      <TextField
        label="Note for caregivers (optional)"
        value={note}
        onChangeText={setNote}
        placeholder="e.g. Please call today"
      />
      {error ? <Text style={[styles.meta, { color: colors.danger }]}>{error}</Text> : null}
      {sent ? <Text style={[styles.meta, { color: colors.success }]}>Sent. Caregivers have been notified.</Text> : null}
      <Button
        label={send.isPending ? "Sending…" : replace ? "Reassign" : hasAssignees ? "Send again" : "Send to caregivers"}
        onPress={submit}
        disabled={send.isPending}
      />
    </View>
  );
}

// Caregiver: pick the task up, then report back to the admin.
export function LeadCaregiverPanel({ lead, userId }: { lead: LeadSummary; userId: string }) {
  const { colors } = useTheme();
  const refresh = useRefreshLead(lead.interest_id);
  const [outcome, setOutcome] = useState<LeadOutcome>();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);

  const pick = useMutation({
    mutationFn: () => pickLead(lead.interest_id),
    onSuccess: async () => {
      setError(undefined);
      await refresh();
    },
    onError: async (err) => {
      setError(apiErrorMessage(err, "Could not pick this task."));
      await refresh();
    },
  });

  const respond = useMutation({
    mutationFn: () => respondLead(lead.interest_id, { outcome: outcome as LeadOutcome, note: note.trim() || undefined }),
    onSuccess: async () => {
      setError(undefined);
      setSent(true);
      setOutcome(undefined);
      setNote("");
      await refresh();
    },
    onError: (err) => {
      setSent(false);
      setError(apiErrorMessage(err, "Could not send your update."));
    },
  });

  if (!lead.owner_id) {
    return (
      <View style={styles.panel}>
        <Text style={[styles.meta, { color: colors.inkMuted }]}>
          Nobody has picked this up yet. Tap below so the other caregivers know you are handling it.
        </Text>
        {error ? <Text style={[styles.meta, { color: colors.danger }]}>{error}</Text> : null}
        <Button label={pick.isPending ? "Picking…" : "I'll handle this"} onPress={() => pick.mutate()} disabled={pick.isPending} />
      </View>
    );
  }

  if (lead.owner_id !== userId) {
    return (
      <Text style={[styles.meta, { color: colors.inkMuted }]}>
        {lead.owner_name ?? "Another caregiver"} is handling this task.
      </Text>
    );
  }

  const feedbackNeeded = outcome === "NOT_INTERESTED";
  return (
    <View style={styles.panel}>
      <Text style={[styles.heading, { color: colors.ink }]}>Report back to the admin</Text>
      <Text style={[styles.meta, { color: colors.inkMuted }]}>
        Call them, answer their questions, visit if they are interested. If not interested, ask why.
      </Text>
      <View style={styles.chips}>
        {LEAD_OUTCOMES.map((item) => (
          <Chip key={item} label={OUTCOME_LABEL[item]} selected={outcome === item} onPress={() => setOutcome(item)} />
        ))}
      </View>
      <TextField
        label={feedbackNeeded ? "Their feedback (required)" : "Note (optional)"}
        value={note}
        onChangeText={setNote}
        placeholder={feedbackNeeded ? "Why are they not interested?" : "What happened?"}
      />
      {error ? <Text style={[styles.meta, { color: colors.danger }]}>{error}</Text> : null}
      {sent ? <Text style={[styles.meta, { color: colors.success }]}>Update sent to the admin.</Text> : null}
      <Button
        label={respond.isPending ? "Sending…" : "Send update"}
        onPress={() => {
          if (!outcome) {
            setError("Choose what happened first.");
            return;
          }
          setSent(false);
          respond.mutate();
        }}
        disabled={respond.isPending}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  heading: { fontFamily, fontSize: 18, fontWeight: "800" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  meta: { fontFamily, fontSize: 16, lineHeight: 22 },
});
