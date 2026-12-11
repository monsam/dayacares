import type { CreateInterestRequest } from "@daya/shared";
import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
    Image,
    Linking,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    useWindowDimensions,
    View,
} from "react-native";
import { submitInterest } from "../../api/interest";
import { useTheme } from "../../theme/ThemeContext";
import { fontFamily, type } from "../../theme/tokens";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { TextField } from "../../ui/TextField";

const logo = require("../../../assets/logo.png");

// ---------------------------------------------------------------------------
// EDIT HERE: where the "Become a member" button on the thank-you screen goes.
// Put a full link (e.g. "https://dayacares.example/membership") to open a page.
// Leave it empty and the button will start a phone call to the centre instead.
// ---------------------------------------------------------------------------
const BECOME_MEMBER_URL = "";
const CONTACT_PHONE = "0343 240 0000";

const COMMENT_MAX = 500;

type FormState = {
  registrant_name: string;
  phone_number: string;
  email: string;
  address: string;
  recipient_name: string;
  relation: string;
  comments: string;
};
type Errors = Partial<Record<keyof FormState, string>>;

const EMPTY: FormState = {
  registrant_name: "",
  phone_number: "",
  email: "",
  address: "",
  recipient_name: "",
  relation: "",
  comments: "",
};

function validate(form: FormState): Errors {
  const errors: Errors = {};
  if (!form.registrant_name.trim()) errors.registrant_name = "Enter your name.";
  const digits = form.phone_number.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) errors.phone_number = "Enter a valid phone number.";
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = "Enter a valid email address.";
  }
  if (!form.address.trim()) errors.address = "Enter your address.";
  if (!form.recipient_name.trim()) errors.recipient_name = "Enter the name of the person who needs care.";
  if (!form.relation.trim()) errors.relation = "Tell us how you are related.";
  return errors;
}

function apiError(err: unknown): string {
  if (err && typeof err === "object" && "response" in err) {
    const message = (err as { response?: { data?: { error?: string } } }).response?.data?.error;
    if (message) return message;
  }
  return "We could not send your details. Please check your connection and try again.";
}

function CommentBox({ value, onChangeText }: { value: string; onChangeText: (value: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.commentWrap}>
      <Text style={[styles.fieldLabel, { color: colors.ink }]}>Comments or questions (optional)</Text>
      <TextInput
        accessibilityLabel="Comments or questions"
        value={value}
        onChangeText={onChangeText}
        placeholder="Anything else you would like us to know?"
        placeholderTextColor={colors.inkMuted}
        multiline
        numberOfLines={4}
        maxLength={COMMENT_MAX}
        textAlignVertical="top"
        style={[styles.commentInput, { color: colors.ink }]}
      />
      <Text style={[styles.counter, { color: colors.inkMuted }]}>
        {value.length}/{COMMENT_MAX}
      </Text>
    </View>
  );
}

export function InterestedScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 720;
  const scrollRef = useRef<ScrollView>(null);

  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState(false);

  const mutation = useMutation({
    mutationFn: (payload: CreateInterestRequest) => submitInterest(payload),
    onSuccess: () => {
      setForm(EMPTY);
      setDone(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    },
  });

  const set = (key: keyof FormState) => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const openMembership = () => {
    const target = BECOME_MEMBER_URL || `tel:${CONTACT_PHONE.replace(/\s/g, "")}`;
    void Linking.openURL(target);
  };

  const onSubmit = () => {
    if (mutation.isPending) return;
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    mutation.mutate({
      registrant_name: form.registrant_name.trim(),
      phone_number: form.phone_number.trim(),
      email: form.email.trim() || undefined,
      address: form.address.trim(),
      recipient_name: form.recipient_name.trim(),
      relation: form.relation.trim(),
      comments: form.comments.trim() || undefined,
    });
  };

  const rowStyle = [styles.row, isWide && styles.rowWide];
  const cellStyle = [styles.cell, isWide && styles.cellWide];

  return (
    <ScrollView
      ref={scrollRef}
      style={{ backgroundColor: colors.paper }}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
    >
      {/* Top bar: logo + Back, same placement as the landing page */}
      <View style={styles.topBar}>
        <Image source={logo} style={styles.logo} resizeMode="contain" accessibilityLabel="DAYA CARES" />
        <View style={styles.backBtn}>
          <Button label="Back" variant="secondary" size="compact" onPress={goBack} />
        </View>
      </View>

      <View style={styles.inner}>
        {done ? (
          <Card style={styles.successCard}>
            <View style={[styles.successIcon, { backgroundColor: colors.successSoft }]}>
              <Ionicons name="checkmark-circle-outline" size={40} color={colors.success} />
            </View>
            <Text style={[styles.successTitle, { color: colors.navy }]}>Thank you for showing interest</Text>
            <Text style={[styles.body, { color: colors.ink }]}>
              We have collected your details. We will contact you soon.
            </Text>

            <View style={[styles.divider, { backgroundColor: colors.line }]} />

            <Text style={[styles.sectionTitle, { color: colors.navy }]}>Ready to join us?</Text>
            <Text style={[styles.body, { color: colors.inkMuted }]}>
              Become a member to start receiving care from the Daya Cares team.
            </Text>
            <View style={styles.actions}>
              <Button label="Become a member" onPress={openMembership} />
              <Button label="Back to home" variant="secondary" onPress={() => router.replace("/")} />
            </View>
          </Card>
        ) : (
          <>
            <View style={styles.heading}>
              <Text style={[styles.title, { color: colors.navy }]}>Show your interest</Text>
              <Text style={[styles.lead, { color: colors.inkMuted }]}>
                Tell us a little about you and the person you would like us to care for. Our team will contact you
                soon.
              </Text>
            </View>

            <Card style={styles.formCard}>
              <Text style={[styles.sectionTitle, { color: colors.navy }]}>About you</Text>
              <View style={rowStyle}>
                <View style={cellStyle}>
                  <TextField
                    label="Your name"
                    value={form.registrant_name}
                    onChangeText={set("registrant_name")}
                    error={errors.registrant_name}
                  />
                </View>
                <View style={cellStyle}>
                  <TextField
                    label="Phone number"
                    value={form.phone_number}
                    onChangeText={set("phone_number")}
                    keyboardType="phone-pad"
                    error={errors.phone_number}
                  />
                </View>
              </View>
              <TextField
                label="Email (optional)"
                value={form.email}
                onChangeText={set("email")}
                keyboardType="email-address"
                error={errors.email}
              />
              <TextField
                label="Address"
                value={form.address}
                onChangeText={set("address")}
                error={errors.address}
              />

              <View style={[styles.divider, { backgroundColor: colors.line }]} />

              <Text style={[styles.sectionTitle, { color: colors.navy }]}>About the person who needs care</Text>
              <View style={rowStyle}>
                <View style={cellStyle}>
                  <TextField
                    label="Their name"
                    value={form.recipient_name}
                    onChangeText={set("recipient_name")}
                    error={errors.recipient_name}
                  />
                </View>
                <View style={cellStyle}>
                  <TextField
                    label="Your relation to them"
                    value={form.relation}
                    onChangeText={set("relation")}
                    placeholder="e.g. Son, Daughter, Neighbour"
                    error={errors.relation}
                  />
                </View>
              </View>

              <CommentBox value={form.comments} onChangeText={set("comments")} />

              {mutation.isError ? (
                <Text style={[styles.errorText, { color: colors.danger }]}>{apiError(mutation.error)}</Text>
              ) : null}

              <Button
                label={mutation.isPending ? "Sending…" : "Send my details"}
                disabled={mutation.isPending}
                onPress={onSubmit}
              />
            </Card>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1, paddingBottom: 48 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 12,
  },
  logo: { width: 140, height: 48 },
  backBtn: { width: 100 },

  inner: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 16,
    gap: 16,
  },
  heading: { gap: 8 },
  title: { fontFamily, fontSize: type.display, fontWeight: "700", lineHeight: 42 },
  lead: { fontFamily, fontSize: type.body, lineHeight: 26 },

  formCard: { gap: 16, padding: 24 },
  sectionTitle: { fontFamily, fontSize: 20, fontWeight: "700" },
  row: { gap: 16 },
  rowWide: { flexDirection: "row" },
  cell: { minWidth: 0 },
  cellWide: { flex: 1 },
  divider: { height: 1, alignSelf: "stretch" },

  commentWrap: { alignSelf: "stretch", gap: 8 },
  fieldLabel: { fontFamily, fontSize: type.label, fontWeight: "600" },
  commentInput: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: "#C5D4E4",
    backgroundColor: "#EAF2FA",
    borderRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily,
    fontSize: 16,
  },
  counter: { fontFamily, fontSize: 13, textAlign: "right" },
  errorText: { fontFamily, fontSize: 16, lineHeight: 22 },

  successCard: { gap: 14, padding: 28, alignItems: "flex-start" },
  successIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  successTitle: { fontFamily, fontSize: 28, fontWeight: "700", lineHeight: 34 },
  body: { fontFamily, fontSize: type.body, lineHeight: 26 },
  actions: { alignSelf: "stretch", gap: 12, marginTop: 8 },
});
