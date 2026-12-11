import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import type { CreateInterestSubmission } from "@daya/shared";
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

const MAX_PEOPLE = 5;

type PersonRow = { recipient_name: string; relation: string };
type FormState = {
  registrant_name: string;
  phone_number: string;
  email: string;
  address: string;
  comments: string;
  recipients: PersonRow[];
};
type Errors = Partial<Record<Exclude<keyof FormState, "recipients">, string>>;
type PersonErrors = Partial<Record<keyof PersonRow, string>>[];

const blankPerson = (): PersonRow => ({ recipient_name: "", relation: "" });

const EMPTY: FormState = {
  registrant_name: "",
  phone_number: "",
  email: "",
  address: "",
  comments: "",
  recipients: [blankPerson()],
};

function validate(form: FormState): { errors: Errors; personErrors: PersonErrors; ok: boolean } {
  const errors: Errors = {};
  if (!form.registrant_name.trim()) errors.registrant_name = "Enter your name.";
  const digits = form.phone_number.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) errors.phone_number = "Enter a valid phone number.";
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = "Enter a valid email address.";
  }
  if (!form.address.trim()) errors.address = "Enter your address.";
  const personErrors: PersonErrors = form.recipients.map((person) => ({
    recipient_name: person.recipient_name.trim() ? undefined : "Enter the name of the person who needs care.",
    relation: person.relation.trim() ? undefined : "Tell us how you are related.",
  }));
  const ok =
    Object.keys(errors).length === 0 &&
    personErrors.every((entry) => !entry.recipient_name && !entry.relation);
  return { errors, personErrors, ok };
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
  const [personErrors, setPersonErrors] = useState<PersonErrors>([]);
  const [done, setDone] = useState(false);
  const [peopleCount, setPeopleCount] = useState(1);

  const mutation = useMutation({
    mutationFn: (payload: CreateInterestSubmission) => submitInterest(payload),
    onSuccess: (_result, payload) => {
      setPeopleCount(payload.recipients.length);
      setPersonErrors([]);
      setForm(EMPTY);
      setDone(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    },
  });

  const set = (key: Exclude<keyof FormState, "recipients">) => (value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };

  // "Add member": each extra person gets their own name and relation fields.
  const setPerson = (index: number, patch: Partial<PersonRow>) => {
    setForm((current) => ({
      ...current,
      recipients: current.recipients.map((person, i) => (i === index ? { ...person, ...patch } : person)),
    }));
    setPersonErrors((current) => current.map((entry, i) => (i === index ? {} : entry)));
  };
  const addPerson = () =>
    setForm((current) =>
      current.recipients.length >= MAX_PEOPLE ? current : { ...current, recipients: [...current.recipients, blankPerson()] },
    );
  const removePerson = (index: number) => {
    setForm((current) => ({ ...current, recipients: current.recipients.filter((_, i) => i !== index) }));
    setPersonErrors((current) => current.filter((_, i) => i !== index));
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const openMembership = () => {
    const target = BECOME_MEMBER_URL || `tel:${CONTACT_PHONE.replace(/\s/g, "")}`;
    void Linking.openURL(target);
  };

  const onSubmit = () => {
    if (mutation.isPending) return;
    const result = validate(form);
    setErrors(result.errors);
    setPersonErrors(result.personErrors);
    if (!result.ok) return;
    mutation.mutate({
      registrant_name: form.registrant_name.trim(),
      phone_number: form.phone_number.trim(),
      email: form.email.trim() || undefined,
      address: form.address.trim(),
      comments: form.comments.trim() || undefined,
      recipients: form.recipients.map((person) => ({
        recipient_name: person.recipient_name.trim(),
        relation: person.relation.trim(),
      })),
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
              {peopleCount > 1
                ? `We have collected your details for ${peopleCount} people. We will contact you soon.`
                : "We have collected your details. We will contact you soon."}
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

              <Text style={[styles.sectionTitle, { color: colors.navy }]}>
                {form.recipients.length > 1 ? "About the people who need care" : "About the person who needs care"}
              </Text>

              {form.recipients.map((person, index) => (
                <View
                  key={index}
                  style={[
                    form.recipients.length > 1 ? styles.personBlock : null,
                    form.recipients.length > 1 && { borderColor: colors.line },
                  ]}
                >
                  {form.recipients.length > 1 ? (
                    <View style={styles.personHead}>
                      <Text style={[styles.personTitle, { color: colors.ink }]}>Person {index + 1}</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove person ${index + 1}`}
                        onPress={() => removePerson(index)}
                        hitSlop={8}
                      >
                        <Text style={[styles.removeText, { color: colors.danger }]}>Remove</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  <View style={rowStyle}>
                    <View style={cellStyle}>
                      <TextField
                        label="Their name"
                        value={person.recipient_name}
                        onChangeText={(recipient_name) => setPerson(index, { recipient_name })}
                        error={personErrors[index]?.recipient_name}
                      />
                    </View>
                    <View style={cellStyle}>
                      <TextField
                        label="Your relation to them"
                        value={person.relation}
                        onChangeText={(relation) => setPerson(index, { relation })}
                        placeholder="e.g. Son, Daughter, Neighbour"
                        error={personErrors[index]?.relation}
                      />
                    </View>
                  </View>
                </View>
              ))}

              {form.recipients.length < MAX_PEOPLE ? (
                <View style={styles.addPerson}>
                  <Button label="+ Add member" variant="secondary" onPress={addPerson} />
                  <Text style={[styles.addHint, { color: colors.inkMuted }]}>
                    Asking about more than one person? Add them here.
                  </Text>
                </View>
              ) : null}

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

  personBlock: { borderWidth: 1, borderRadius: 8, padding: 14, gap: 12 },
  personHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  personTitle: { fontFamily, fontSize: 17, fontWeight: "700" },
  removeText: { fontFamily, fontSize: 16, fontWeight: "700" },
  addPerson: { alignSelf: "stretch", gap: 6 },
  addHint: { fontFamily, fontSize: 14, lineHeight: 20 },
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
