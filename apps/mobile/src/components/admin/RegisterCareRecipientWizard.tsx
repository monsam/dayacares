import {
  monthlyFeeForPlan,
  type CareRecipientRegistration,
  type InterestRequestDetail,
  type MedicationEntry,
  type RegistrationContact,
} from "@daya/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { createCareRecipient, getCareRecipientForm, listWorkers, updateCareRecipient } from "../../api/customers";
import { getInterest } from "../../api/interest";
import { useAuth } from "../../auth/AuthContext";
import { useTheme } from "../../theme/ThemeContext";
import { fontFamily, space, type } from "../../theme/tokens";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { MedicationTable } from "../../ui/MedicationTable";
import { FORM_MAX, PageShell } from "../../ui/Page";
import { SelectField } from "../../ui/SelectField";
import { TextField } from "../../ui/TextField";

const STEPS = [
  "Office use & plan",
  "Section A — Care Recipient",
  "Section A — Address",
  "Sections B–C — Emergency",
  "Section D — Medical",
  "Section E — Doctors",
  "Family, consents & submit",
] as const;

// Plan names stay as they are: the billing code picks the monthly fee from them.
const PLANS = ["Essential", "Enhanced", "Comprehensive"];
const GENDERS = ["Male", "Female", "Others"];
const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const CONDITIONS = [
  "Diabetes",
  "Hypertension",
  "Heart-related distress",
  "Respiratory distress",
  "Kidney-related ailments",
  "Stroke history",
  "Arthritis / mobility-related",
];
const DOCUMENTS = [
  "Recent photograph",
  "Identity proof",
  "Address proof",
  "Medical prescription / summary",
  "Health insurance details",
  "Emergency contact details",
];

// ---------------------------------------------------------------------------
// EDIT HERE: allowed ranges for the health measurements.
// ---------------------------------------------------------------------------
const RANGES = {
  heightFt: { min: 1, max: 8 },
  heightIn: { min: 0, max: 11 },
  weight: { min: 20, max: 250 },
  spo2: { min: 50, max: 100 },
  pulse: { min: 30, max: 220 },
  systolic: { min: 50, max: 260 },
  diastolic: { min: 30, max: 160 },
  sugar: { min: 20, max: 600 },
} as const;

const THIS_YEAR = new Date().getFullYear();
const OFFICE_YEARS = { minYear: THIS_YEAR - 10, maxYear: THIS_YEAR + 10 };
const BIRTH_YEARS = { minYear: THIS_YEAR - 120, maxYear: THIS_YEAR };

type Errors = Record<string, string>;
type SetForm = (next: CareRecipientRegistration) => void;
interface StepProps {
  form: CareRecipientRegistration;
  setForm: SetForm;
  errors: Errors;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function emptyContact(): RegistrationContact {
  return { name: "", relationship: "", phone: "", email: "" };
}

function last10(phone: string) {
  return phone.replace(/\D/g, "").slice(-10);
}

function emptyForm(): CareRecipientRegistration {
  return {
    office: {
      plan: "Enhanced",
      recipient_type: "INDIVIDUAL",
      payment_mode: "UPI",
      monthly_fee: String(monthlyFeeForPlan("Enhanced")),
    },
    recipient: { full_name: "", mobile: "", address: "" },
    emergency: { primary: emptyContact(), secondary: emptyContact(), approach: "COORDINATE" },
    medical: { conditions: [] },
    healthcare: {},
    family_updates: { create_login: true },
    consents: { payment_acknowledged: false, recipient_declared: false, documents: [] },
  };
}

// ---------------------------------------------------------------------------
// Draft saving, "Add member from interest" prefill, and clean-up before saving
// ---------------------------------------------------------------------------
function mergeDraft(saved: Partial<CareRecipientRegistration>): CareRecipientRegistration {
  const base = emptyForm();
  return {
    office: { ...base.office, ...saved.office },
    recipient: { ...base.recipient, ...saved.recipient },
    emergency: {
      ...base.emergency,
      ...saved.emergency,
      primary: { ...base.emergency.primary, ...saved.emergency?.primary },
      secondary: { ...emptyContact(), ...saved.emergency?.secondary },
    },
    medical: { ...base.medical, ...saved.medical },
    healthcare: { ...base.healthcare, ...saved.healthcare },
    family_updates: { ...base.family_updates, ...saved.family_updates },
    consents: { ...base.consents, ...saved.consents },
  };
}

function hasContent(form: CareRecipientRegistration) {
  return JSON.stringify(form) !== JSON.stringify(emptyForm());
}

function prefillFromInterest(base: CareRecipientRegistration, interest: InterestRequestDetail): CareRecipientRegistration {
  const phone = last10(interest.phone_number);
  return {
    ...base,
    recipient: { ...base.recipient, full_name: interest.recipient_name, address: interest.address },
    emergency: {
      ...base.emergency,
      primary: { name: interest.registrant_name, relationship: interest.relation, phone, email: interest.email ?? "" },
    },
    family_updates: {
      ...base.family_updates,
      name: interest.registrant_name,
      relationship: interest.relation,
      mobile: phone,
      email: interest.email ?? "",
    },
  };
}

function summarizeMedication(rows: MedicationEntry[]) {
  return rows
    .filter((row) => row.name.trim())
    .map((row) => [row.name.trim(), row.dose.trim(), row.frequency.trim()].filter(Boolean).join(" · "))
    .join("; ");
}

function legacyMedication(text?: string): MedicationEntry[] {
  return text?.trim() ? [{ name: text.trim(), dose: "", frequency: "" }] : [];
}

// Drops empty medicine rows and keeps the one-line summary in step with the table.
function cleanForm(form: CareRecipientRegistration): CareRecipientRegistration {
  if (form.medical.medication_list === undefined) return form;
  const rows = form.medical.medication_list
    .map((row) => ({ name: row.name.trim(), dose: row.dose.trim(), frequency: row.frequency.trim() }))
    .filter((row) => row.name || row.dose || row.frequency);
  return { ...form, medical: { ...form.medical, medication_list: rows, medications: summarizeMedication(rows) } };
}

// ---------------------------------------------------------------------------
// Input cleaning and validation helpers
// ---------------------------------------------------------------------------
function cleanPhone(raw: string) {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2); // pasted +91 number
  return digits.slice(0, 10);
}

function cleanNumber(raw: string, decimals = false) {
  const cleaned = raw.replace(decimals ? /[^\d.]/g : /\D/g, "");
  if (!decimals) return cleaned;
  const [whole, ...rest] = cleaned.split(".");
  return rest.length ? `${whole}.${rest.join("")}` : whole;
}

function phoneError(value: string | undefined, required = false) {
  const v = (value ?? "").trim();
  if (!v) return required ? "Enter a 10-digit mobile number." : undefined;
  return /^\d{10}$/.test(v) ? undefined : "Mobile number must be exactly 10 digits.";
}

function emailError(value?: string) {
  const v = (value ?? "").trim();
  if (!v) return undefined;
  return EMAIL_RE.test(v) ? undefined : "Enter a valid email address.";
}

function dateError(value?: string) {
  const v = (value ?? "").trim();
  if (!v) return undefined;
  const date = new Date(`${v}T00:00:00Z`);
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v;
  return ok ? undefined : "Use the format YYYY-MM-DD, for example 2026-11-17.";
}

function rangeError(value: string | undefined, label: string, min: number, max: number, unit: string) {
  const v = (value ?? "").trim();
  if (!v) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return `${label} must be between ${min} and ${max} ${unit}.`;
  return undefined;
}

// Height is saved as total inches (same as before); the form shows feet and inches.
function splitHeight(totalInches?: string) {
  const total = Number(totalInches);
  if (!totalInches || !Number.isFinite(total) || total <= 0) return { ft: "", inch: "" };
  const ft = Math.floor(total / 12);
  return { ft: String(ft), inch: String(Math.round((total - ft * 12) * 10) / 10) };
}

function joinHeight(ft: string, inch: string) {
  if (!ft.trim() && !inch.trim()) return "";
  return String(Math.round((Number(ft || 0) * 12 + Number(inch || 0)) * 10) / 10);
}

// Blood pressure is saved as "120/80" (same as before); the form shows two fields.
function splitBp(bp?: string) {
  const [sys = "", dia = ""] = (bp ?? "").split("/");
  return { sys: sys.trim(), dia: dia.trim() };
}

function validate(step: number, form: CareRecipientRegistration): Errors {
  const e: Errors = {};
  const put = (key: string, message?: string) => {
    if (message) e[key] = message;
  };

  if (step === 0) {
    if (!form.office.plan) e.plan = "Select a membership plan.";
    put("registration_date", dateError(form.office.registration_date));
    put("service_commences_on", dateError(form.office.service_commences_on));
    put("payment_date", dateError(form.office.payment_date));
  }

  if (step === 1) {
    const r = form.recipient;
    if (!r.full_name.trim()) e.full_name = "Full name is required.";
    put("mobile", phoneError(r.mobile, true));
    put("alternate_mobile", phoneError(r.alternate_mobile));
    put("email", emailError(r.email));
    put("date_of_birth", dateError(r.date_of_birth));
    if (!e.date_of_birth && r.date_of_birth?.trim()) {
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      if (r.date_of_birth.trim() > todayIso) e.date_of_birth = "Date of birth cannot be in the future.";
    }
    put("weight_kg", rangeError(r.weight_kg, "Weight", RANGES.weight.min, RANGES.weight.max, "kg"));
    put("spo2", rangeError(r.spo2, "Oxygen saturation", RANGES.spo2.min, RANGES.spo2.max, "%"));
    put("pulse", rangeError(r.pulse, "Pulse rate", RANGES.pulse.min, RANGES.pulse.max, "bpm"));
    put("sugar", rangeError(r.sugar, "Random sugar", RANGES.sugar.min, RANGES.sugar.max, "mg/dL"));

    if (r.height_in) {
      const total = Number(r.height_in);
      const min = RANGES.heightFt.min * 12;
      const max = RANGES.heightFt.max * 12 + RANGES.heightIn.max;
      if (!Number.isFinite(total) || total < min || total > max) {
        e.height = `Enter feet (${RANGES.heightFt.min}–${RANGES.heightFt.max}) and inches (${RANGES.heightIn.min}–${RANGES.heightIn.max}).`;
      }
    }

    const { sys, dia } = splitBp(r.bp);
    if (sys || dia) {
      if (!sys || !dia) {
        e.bp = "Enter both the upper (systolic) and lower (diastolic) numbers.";
      } else {
        const range =
          rangeError(sys, "Systolic", RANGES.systolic.min, RANGES.systolic.max, "mmHg") ??
          rangeError(dia, "Diastolic", RANGES.diastolic.min, RANGES.diastolic.max, "mmHg");
        if (range) e.bp = range;
        else if (Number(sys) <= Number(dia)) e.bp = "Systolic (upper) must be higher than diastolic (lower).";
      }
    }
  }

  if (step === 2) {
    if (!form.recipient.address.trim()) e.address = "Residential address is required.";
    const pin = form.recipient.pin_code?.trim();
    if (pin && !/^\d{6}$/.test(pin)) e.pin_code = "PIN code must be exactly 6 digits.";
  }

  if (step === 3) {
    const { primary, secondary, extra_phone } = form.emergency;
    if (!primary.name.trim()) e.primary_name = "Primary contact name is required.";
    put("primary_phone", phoneError(primary.phone, true));
    put("primary_email", emailError(primary.email));
    put("secondary_phone", phoneError(secondary?.phone));
    put("secondary_email", emailError(secondary?.email));
    put("extra_phone", phoneError(extra_phone));
  }

  if (step === 4) {
    const missingName = (form.medical.medication_list ?? []).some(
      (row) => !row.name.trim() && (row.dose.trim() || row.frequency.trim()),
    );
    if (missingName) e.medications = "Enter the medicine name for every row that has a dose or frequency.";
  }

  if (step === 6) {
    const f = form.family_updates;
    const hasFamily = Boolean(f.name?.trim() || f.mobile?.trim());
    if (f.create_login && hasFamily) {
      if (!f.name?.trim()) e.family_name = "Enter the family member's name, or clear the mobile.";
      if (!f.mobile?.trim()) e.family_mobile = "Enter the family member's 10-digit mobile, or clear the name.";
    }
    put("family_mobile", phoneError(f.mobile));
    put("family_email", emailError(f.email));
    if (
      f.create_login &&
      !e.family_mobile &&
      f.mobile &&
      last10(f.mobile) === last10(form.recipient.mobile)
    ) {
      e.family_mobile = "Family mobile must be different from the Care Recipient mobile on Section A.";
    }
    if (!form.consents.payment_acknowledged || !form.consents.recipient_declared) {
      e.consents = "Tick payment terms and the Care Recipient declaration.";
    }
  }

  return e;
}

export function RegisterCareRecipientWizard() {
  const { colors } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { session, ready } = useAuth();
  const { customerId, interestId: interestParam } = useLocalSearchParams<{ customerId?: string; interestId?: string }>();
  const editingId = typeof customerId === "string" ? customerId : undefined;
  const interestId = typeof interestParam === "string" ? interestParam : undefined;
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<CareRecipientRegistration>(emptyForm);
  const [error, setError] = useState<string>();
  const [errors, setErrors] = useState<Errors>({});
  const [doneMessage, setDoneMessage] = useState<string>();
  const [bannerHidden, setBannerHidden] = useState(false);

  // --- Draft saving: what the admin typed survives leaving the page, a refresh or a closed tab ---
  const draftKey =
    !editingId && session ? `daya.registerDraft.v1:${session.user_id}:${interestId ?? "new"}` : undefined;
  const [draftReady, setDraftReady] = useState(Boolean(editingId));
  const [restored, setRestored] = useState(false);
  const submitted = useRef(false);
  const prefilled = useRef(false);

  useEffect(() => {
    if (editingId) {
      setDraftReady(true);
      return;
    }
    if (!draftKey) return;
    let cancelled = false;
    AsyncStorage.getItem(draftKey)
      .then((raw) => {
        if (cancelled || !raw) return;
        const saved = JSON.parse(raw) as { form?: Partial<CareRecipientRegistration>; step?: number };
        if (!saved.form) return;
        setForm(mergeDraft(saved.form));
        setStep(Math.min(Math.max(saved.step ?? 0, 0), STEPS.length - 1));
        setRestored(true);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setDraftReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [draftKey, editingId]);

  useEffect(() => {
    if (editingId || !draftKey || !draftReady || submitted.current) return;
    const timer = setTimeout(() => {
      if (hasContent(form)) {
        AsyncStorage.setItem(draftKey, JSON.stringify({ form, step, savedAt: Date.now() })).catch(() => undefined);
      } else {
        AsyncStorage.removeItem(draftKey).catch(() => undefined);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [form, step, draftKey, draftReady, editingId]);

  // --- "Add member" from an Interested notification: pre-fill from the interest request ---
  const interestQuery = useQuery({
    queryKey: ["interest", interestId],
    queryFn: () => getInterest(interestId as string),
    enabled: Boolean(session?.role === "ADMIN" && interestId && !editingId),
    retry: 1,
  });

  useEffect(() => {
    const interest = interestQuery.data;
    if (!interest || !draftReady || restored || prefilled.current) return;
    prefilled.current = true;
    setForm((current) => prefillFromInterest(current, interest));
  }, [interestQuery.data, draftReady, restored]);

  const startOver = () => {
    if (draftKey) AsyncStorage.removeItem(draftKey).catch(() => undefined);
    setForm(interestQuery.data ? prefillFromInterest(emptyForm(), interestQuery.data) : emptyForm());
    setStep(0);
    setErrors({});
    setError(undefined);
    setRestored(false);
    setBannerHidden(false);
  };

  const existing = useQuery({
    queryKey: ["member-form", editingId],
    queryFn: () => getCareRecipientForm(editingId as string),
    enabled: Boolean(session?.role === "ADMIN" && editingId),
  });

  useEffect(() => {
    if (existing.data?.registration) {
      setForm(existing.data.registration);
    }
  }, [existing.data]);

  const workersQuery = useQuery({
    queryKey: ["workers"],
    queryFn: listWorkers,
    enabled: session?.role === "ADMIN",
  });

  useEffect(() => {
    if (ready && session?.role !== "ADMIN") {
      router.replace(session ? "/home" : "/");
    }
  }, [ready, session, router]);

  // Once errors are on screen, re-check as the admin fixes each field.
  const showingErrors = Object.keys(errors).length > 0;
  useEffect(() => {
    if (!showingErrors) return;
    const found = validate(step, form);
    setErrors(found);
    if (Object.keys(found).length === 0) setError(undefined);
  }, [form, step, showingErrors]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = cleanForm(form);
      // Lets the server mark the "Interested" lead as joined once this member is saved.
      if (interestId && !editingId) payload.interest_id = interestId;
      return editingId ? updateCareRecipient(editingId, payload) : createCareRecipient(payload);
    },
    onSuccess: (result) => {
      submitted.current = true;
      if (draftKey) AsyncStorage.removeItem(draftKey).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["home"] });
      queryClient.invalidateQueries({ queryKey: ["member-form"] });
      const familyLine = result.family
        ? result.family.linked_existing
          ? ` Linked existing family login ${result.family.username}.`
          : ` Created family user ${result.family.username} (password Daya@2026).`
        : "";
      setDoneMessage(
        editingId
          ? `${result.customer.name} was saved on the ${result.customer.plan} plan.`
          : `${result.customer.name} is now ${result.customer.customer_id} on the ${result.customer.plan} plan.${familyLine}`,
      );
    },
    onError: (err) => {
      const message =
        err && typeof err === "object" && "response" in err
          ? String((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? err)
          : err instanceof Error
            ? err.message
            : "Could not save registration.";
      setError(message);
    },
  });

  const goTo = (target: number) => {
    setError(undefined);
    setErrors({});
    setStep(Math.max(0, Math.min(target, STEPS.length - 1)));
  };

  const checkStep = () => {
    const found = validate(step, form);
    setErrors(found);
    if (Object.keys(found).length) {
      setError("Please fix the highlighted fields.");
      return false;
    }
    setError(undefined);
    return true;
  };

  const next = () => {
    if (checkStep()) goTo(step + 1);
  };

  const stepProps: StepProps = { form, setForm, errors };

  return (
    <PageShell title={editingId ? "Edit member" : "Register"} backTo="/admin/members" backLabel="Members" maxWidth={FORM_MAX}>
      {doneMessage ? (
        <Card style={styles.doneCard}>
          <Text style={[styles.doneTitle, { color: colors.success }]}>
            {editingId ? "Care Recipient updated" : "Care Recipient registered"}
          </Text>
          <Text style={[styles.copy, { color: colors.ink }]}>{doneMessage}</Text>
          <View style={styles.actions}>
            <Button label="View members" onPress={() => router.replace("/admin/members")} />
            {editingId ? null : (
              <Button
                label="Register another"
                variant="secondary"
                onPress={() => {
                  submitted.current = false;
                  prefilled.current = true;
                  setDoneMessage(undefined);
                  setForm(emptyForm());
                  setStep(0);
                  if (interestId) router.replace("/admin/register");
                }}
              />
            )}
          </View>
        </Card>
      ) : (
        <>
        <Text style={[styles.kicker, { color: colors.blue }]}>
          {editingId ? "Edit saved registration" : "Care Recipient Registration Form"}
        </Text>
        <Text style={[styles.title, { color: colors.ink }]}>{STEPS[step]}</Text>
        <Text style={[styles.progress, { color: colors.inkMuted }]}>
          Step {step + 1} of {STEPS.length}
        </Text>
        <View style={[styles.track, { backgroundColor: colors.line }]}>
          <View style={[styles.trackFill, { width: `${((step + 1) / STEPS.length) * 100}%`, backgroundColor: colors.blue }]} />
        </View>
        {editingId ? null : (
          <Text style={[styles.hint, { color: colors.inkMuted }]}>
            Your progress is saved automatically on this device, so you can leave and come back.
          </Text>
        )}

        {restored && !bannerHidden ? (
          <View style={[styles.banner, { backgroundColor: colors.blueSoft, borderColor: colors.blue }]}>
            <Text style={[styles.bannerText, { color: colors.ink }]}>
              We restored the registration you were working on.
            </Text>
            <View style={styles.bannerActions}>
              <Button label="Keep editing" size="compact" onPress={() => setBannerHidden(true)} />
              <Button label="Start over" size="compact" variant="secondary" onPress={startOver} />
            </View>
          </View>
        ) : null}

        {interestId && interestQuery.data && !restored ? (
          <View style={[styles.banner, { backgroundColor: colors.blueSoft, borderColor: colors.blue }]}>
            <Text style={[styles.bannerText, { color: colors.ink }]}>
              Pre-filled from the interest request by {interestQuery.data.registrant_name}. Please check each step and
              add the remaining details.
            </Text>
            {interestQuery.data.comments ? (
              <Text style={[styles.hint, { color: colors.inkMuted }]}>Their comment: {interestQuery.data.comments}</Text>
            ) : null}
          </View>
        ) : null}
        {interestId && interestQuery.isError ? (
          <Text style={[styles.error, { color: colors.danger }]}>
            Could not load the interest request. You can still fill in the form by hand.
          </Text>
        ) : null}

        {step === 0 ? <OfficeStep {...stepProps} /> : null}
        {step === 1 ? <RecipientStep {...stepProps} /> : null}
        {step === 2 ? <AddressStep {...stepProps} /> : null}
        {step === 3 ? <EmergencyStep {...stepProps} /> : null}
        {step === 4 ? <MedicalStep {...stepProps} /> : null}
        {step === 5 ? <HealthcareStep {...stepProps} /> : null}
        {step === 6 ? <FinalStep {...stepProps} workers={workersQuery.data ?? []} /> : null}

        {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
        {error && /already (registered|exists|belongs)|different from the Care Recipient/i.test(error) ? (
          <View style={styles.actions}>
            <Button label="Edit Care Recipient mobile" variant="secondary" onPress={() => goTo(1)} />
            <Button label="Open Members" variant="secondary" onPress={() => router.push("/admin/members")} />
          </View>
        ) : null}

        <View style={styles.actions}>
          {step > 0 ? <Button label="Back" variant="secondary" onPress={() => goTo(step - 1)} /> : null}
          {step < STEPS.length - 1 ? (
            <Button label="Continue" onPress={next} />
          ) : (
            <Button
              label={mutation.isPending ? "Saving…" : editingId ? "Save changes" : "Submit registration"}
              onPress={() => {
                if (!checkStep()) return;
                mutation.mutate();
              }}
              disabled={mutation.isPending}
            />
          )}
        </View>
        </>
      )}
    </PageShell>
  );
}

// ---------------------------------------------------------------------------
// Small field components
// ---------------------------------------------------------------------------
function PhoneField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <TextField
      label={label}
      value={value ?? ""}
      onChangeText={(text) => onChange(cleanPhone(text))}
      keyboardType="phone-pad"
      placeholder="10-digit number"
      helper="10 digits, without +91 or spaces"
      error={error}
    />
  );
}

function NumberField({
  label,
  value,
  onChange,
  unit,
  min,
  max,
  decimals,
  error,
}: {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  unit: string;
  min: number;
  max: number;
  decimals?: boolean;
  error?: string;
}) {
  const { colors } = useTheme();
  return (
    <TextField
      label={label}
      value={value ?? ""}
      onChangeText={(text) => onChange(cleanNumber(text, decimals))}
      keyboardType={decimals ? "decimal-pad" : "numeric"}
      helper={`${min}–${max} ${unit}`}
      error={error}
      accessory={<Text style={[styles.unit, { color: colors.inkMuted }]}>{unit}</Text>}
    />
  );
}

function Pair({ children }: { children: ReactNode }) {
  return <View style={styles.pair}>{children}</View>;
}

function Half({ children }: { children: ReactNode }) {
  return <View style={styles.half}>{children}</View>;
}

function HeightField({
  value,
  onChange,
  error,
}: {
  value?: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const { colors } = useTheme();
  const initial = splitHeight(value);
  const [ft, setFt] = useState(initial.ft);
  const [inch, setInch] = useState(initial.inch);

  const update = (nextFt: string, nextInch: string) => {
    setFt(nextFt);
    setInch(nextInch);
    onChange(joinHeight(nextFt, nextInch));
  };

  return (
    <View style={styles.group}>
      <Text style={[styles.groupLabel, { color: colors.ink }]}>Height</Text>
      <Pair>
        <Half>
          <TextField
            label="Feet"
            value={ft}
            keyboardType="numeric"
            helper={`${RANGES.heightFt.min}–${RANGES.heightFt.max} ft`}
            onChangeText={(text) => {
              const digits = cleanNumber(text).slice(0, 1);
              if (digits === "" || Number(digits) <= RANGES.heightFt.max) update(digits, inch);
            }}
            accessory={<Text style={[styles.unit, { color: colors.inkMuted }]}>ft</Text>}
          />
        </Half>
        <Half>
          <TextField
            label="Inches"
            value={inch}
            keyboardType="numeric"
            helper={`${RANGES.heightIn.min}–${RANGES.heightIn.max} in`}
            onChangeText={(text) => {
              const digits = cleanNumber(text).slice(0, 2);
              if (digits === "" || Number(digits) <= RANGES.heightIn.max) update(ft, digits);
            }}
            accessory={<Text style={[styles.unit, { color: colors.inkMuted }]}>in</Text>}
          />
        </Half>
      </Pair>
      {error ? <Text style={[styles.fieldError, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

function BpField({
  value,
  onChange,
  error,
}: {
  value?: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const { colors } = useTheme();
  const { sys, dia } = splitBp(value);
  const update = (nextSys: string, nextDia: string) => onChange(nextSys || nextDia ? `${nextSys}/${nextDia}` : "");

  return (
    <View style={styles.group}>
      <Text style={[styles.groupLabel, { color: colors.ink }]}>Blood pressure</Text>
      <Pair>
        <Half>
          <TextField
            label="Systolic (upper)"
            value={sys}
            keyboardType="numeric"
            helper={`${RANGES.systolic.min}–${RANGES.systolic.max} mmHg`}
            onChangeText={(text) => update(cleanNumber(text).slice(0, 3), dia)}
            accessory={<Text style={[styles.unit, { color: colors.inkMuted }]}>mmHg</Text>}
          />
        </Half>
        <Half>
          <TextField
            label="Diastolic (lower)"
            value={dia}
            keyboardType="numeric"
            helper={`${RANGES.diastolic.min}–${RANGES.diastolic.max} mmHg`}
            onChangeText={(text) => update(sys, cleanNumber(text).slice(0, 3))}
            accessory={<Text style={[styles.unit, { color: colors.inkMuted }]}>mmHg</Text>}
          />
        </Half>
      </Pair>
      {error ? <Text style={[styles.fieldError, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------
function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Card style={styles.gap}>
      <View style={styles.sectionHead}>
        <Text style={[styles.section, { color: colors.ink }]}>{title}</Text>
        {hint ? <Text style={[styles.hint, { color: colors.inkMuted }]}>{hint}</Text> : null}
      </View>
      {children}
    </Card>
  );
}

function OfficeStep({ form, setForm, errors }: StepProps) {
  const { colors } = useTheme();
  const office = form.office;
  const setOffice = (patch: Partial<typeof office>) => setForm({ ...form, office: { ...office, ...patch } });

  // Picking a plan fills in that plan's monthly fee (from monthlyFeeForPlan in
  // packages/shared/src/billing.ts), unless the admin typed a custom one.
  const choosePlan = (plan: string) => {
    const previousDefault = String(monthlyFeeForPlan(office.plan));
    const customFee = Boolean(office.monthly_fee) && office.monthly_fee !== previousDefault;
    setOffice({ plan, monthly_fee: customFee ? office.monthly_fee : String(monthlyFeeForPlan(plan)) });
  };

  return (
    <View style={styles.stack}>
      <Section title="Membership">
        <Text style={[styles.chipLabel, { color: colors.ink }]}>Plan</Text>
        <View style={styles.chips}>
          {PLANS.map((plan) => (
            <Chip key={plan} label={plan} selected={office.plan === plan} onPress={() => choosePlan(plan)} />
          ))}
        </View>
        {errors.plan ? <Text style={[styles.fieldError, { color: colors.danger }]}>{errors.plan}</Text> : null}
        <Text style={[styles.chipLabel, { color: colors.ink }]}>Care Recipient type</Text>
        <View style={styles.chips}>
          {(["INDIVIDUAL", "COMPANION"] as const).map((recipient_type) => (
            <Chip
              key={recipient_type}
              label={recipient_type === "INDIVIDUAL" ? "Individual" : "Companion"}
              selected={office.recipient_type === recipient_type}
              onPress={() => setOffice({ recipient_type })}
            />
          ))}
        </View>
      </Section>

      <Section title="Dates">
        <DateField label="Date of registration" value={office.registration_date ?? ""} onChange={(registration_date) => setOffice({ registration_date })} error={errors.registration_date} {...OFFICE_YEARS} />
        <DateField label="Date service commences" value={office.service_commences_on ?? ""} onChange={(service_commences_on) => setOffice({ service_commences_on })} error={errors.service_commences_on} {...OFFICE_YEARS} />
      </Section>

      <Section title="Fees and payment">
        <Pair>
          <Half>
            <TextField label="Registration fee (₹)" value={office.registration_fee ?? ""} onChangeText={(registration_fee) => setOffice({ registration_fee: cleanNumber(registration_fee) })} keyboardType="numeric" />
          </Half>
          <Half>
            <TextField label="Monthly fee (₹)" value={office.monthly_fee ?? ""} onChangeText={(monthly_fee) => setOffice({ monthly_fee: cleanNumber(monthly_fee) })} keyboardType="numeric" helper="Set by the plan. You can change it." />
          </Half>
        </Pair>
        <Text style={[styles.chipLabel, { color: colors.ink }]}>Mode of payment</Text>
        <View style={styles.chips}>
          {["Cash", "UPI", "Bank Transfer", "Other"].map((payment_mode) => (
            <Chip key={payment_mode} label={payment_mode} selected={office.payment_mode === payment_mode} onPress={() => setOffice({ payment_mode })} />
          ))}
        </View>
        <DateField label="Payment date" value={office.payment_date ?? ""} onChange={(payment_date) => setOffice({ payment_date })} error={errors.payment_date} {...OFFICE_YEARS} />
        <TextField label="Payment reference" value={office.payment_reference ?? ""} onChangeText={(payment_reference) => setOffice({ payment_reference })} />
      </Section>
    </View>
  );
}

function RecipientStep({ form, setForm, errors }: StepProps) {
  const { colors } = useTheme();
  const recipient = form.recipient;
  const set = (patch: Partial<typeof recipient>) => setForm({ ...form, recipient: { ...recipient, ...patch } });
  return (
    <View style={styles.stack}>
      <Section title="Personal details for CareFocus">
        <TextField label="Full name" value={recipient.full_name} onChangeText={(full_name) => set({ full_name })} error={errors.full_name} />
        <DateField label="Date of birth" value={recipient.date_of_birth ?? ""} onChange={(date_of_birth) => set({ date_of_birth })} error={errors.date_of_birth} {...BIRTH_YEARS} />
        <Text style={[styles.chipLabel, { color: colors.ink }]}>Gender</Text>
        <View style={styles.chips}>
          {GENDERS.map((gender) => (
            <Chip key={gender} label={gender} selected={recipient.gender === gender} onPress={() => set({ gender: recipient.gender === gender ? undefined : gender })} />
          ))}
        </View>
        <SelectField label="Blood group" value={recipient.blood_group ?? ""} options={BLOOD_GROUPS} onChange={(blood_group) => set({ blood_group })} />
        <TextField label="Hobby" value={recipient.hobby ?? ""} onChangeText={(hobby) => set({ hobby })} />
      </Section>

      <Section title="Contact" hint="Mobile numbers must be 10 digits.">
        <PhoneField label="Mobile number" value={recipient.mobile} onChange={(mobile) => set({ mobile })} error={errors.mobile} />
        <PhoneField label="Alternate number (optional)" value={recipient.alternate_mobile} onChange={(alternate_mobile) => set({ alternate_mobile })} error={errors.alternate_mobile} />
        <TextField label="Email (optional)" value={recipient.email ?? ""} onChangeText={(email) => set({ email })} keyboardType="email-address" error={errors.email} />
      </Section>

      <Section title="Health measurements" hint="All optional. Leave blank if not measured.">
        <HeightField value={recipient.height_in} onChange={(height_in) => set({ height_in })} error={errors.height} />
        <NumberField label="Weight" unit="kg" min={RANGES.weight.min} max={RANGES.weight.max} decimals value={recipient.weight_kg} onChange={(weight_kg) => set({ weight_kg })} error={errors.weight_kg} />
        <NumberField label="Oxygen saturation" unit="%" min={RANGES.spo2.min} max={RANGES.spo2.max} value={recipient.spo2} onChange={(spo2) => set({ spo2 })} error={errors.spo2} />
        <NumberField label="Pulse rate" unit="bpm" min={RANGES.pulse.min} max={RANGES.pulse.max} value={recipient.pulse} onChange={(pulse) => set({ pulse })} error={errors.pulse} />
        <BpField value={recipient.bp} onChange={(nextBp) => set({ bp: nextBp })} error={errors.bp} />
        <NumberField label="Random sugar" unit="mg/dL" min={RANGES.sugar.min} max={RANGES.sugar.max} decimals value={recipient.sugar} onChange={(sugar) => set({ sugar })} error={errors.sugar} />
      </Section>
    </View>
  );
}

function AddressStep({ form, setForm, errors }: StepProps) {
  const recipient = form.recipient;
  const set = (patch: Partial<typeof recipient>) => setForm({ ...form, recipient: { ...recipient, ...patch } });
  return (
    <Card style={styles.gap}>
      <TextField label="Full address" value={recipient.address} onChangeText={(address) => set({ address })} error={errors.address} />
      <Pair>
        <Half>
          <TextField label="Landmark (optional)" value={recipient.landmark ?? ""} onChangeText={(landmark) => set({ landmark })} />
        </Half>
        <Half>
          <TextField
            label="PIN code (optional)"
            value={recipient.pin_code ?? ""}
            onChangeText={(pin_code) => set({ pin_code: cleanNumber(pin_code).slice(0, 6) })}
            keyboardType="numeric"
            helper="6 digits"
            error={errors.pin_code}
          />
        </Half>
      </Pair>
    </Card>
  );
}

function EmergencyStep({ form, setForm, errors }: StepProps) {
  const { colors } = useTheme();
  const setPrimary = (patch: Partial<RegistrationContact>) =>
    setForm({ ...form, emergency: { ...form.emergency, primary: { ...form.emergency.primary, ...patch } } });
  const secondary = form.emergency.secondary ?? emptyContact();
  const setSecondary = (patch: Partial<RegistrationContact>) =>
    setForm({ ...form, emergency: { ...form.emergency, secondary: { ...secondary, ...patch } } });
  return (
    <Card style={styles.gap}>
      <Text style={[styles.section, { color: colors.ink }]}>Care Family member / emergency contact</Text>
      <TextField label="Name" value={form.emergency.primary.name} onChangeText={(name) => setPrimary({ name })} error={errors.primary_name} />
      <TextField label="Relationship (optional)" value={form.emergency.primary.relationship} onChangeText={(relationship) => setPrimary({ relationship })} />
      <PhoneField label="Mobile" value={form.emergency.primary.phone} onChange={(phone) => setPrimary({ phone })} error={errors.primary_phone} />
      <TextField label="Email (optional)" value={form.emergency.primary.email ?? ""} onChangeText={(email) => setPrimary({ email })} keyboardType="email-address" error={errors.primary_email} />
      <Text style={[styles.section, { color: colors.ink }]}>Secondary contact (optional)</Text>
      <TextField label="Name" value={secondary.name} onChangeText={(name) => setSecondary({ name })} />
      <TextField label="Relationship" value={secondary.relationship} onChangeText={(relationship) => setSecondary({ relationship })} />
      <PhoneField label="Mobile" value={secondary.phone} onChange={(phone) => setSecondary({ phone })} error={errors.secondary_phone} />
      <Text style={[styles.section, { color: colors.ink }]}>If family cannot be reached</Text>
      <View style={styles.chips}>
        <Chip
          label="DAYA may coordinate"
          selected={form.emergency.approach === "COORDINATE"}
          onPress={() => setForm({ ...form, emergency: { ...form.emergency, approach: "COORDINATE" } })}
        />
        <Chip
          label="Call additional person"
          selected={form.emergency.approach === "CONTACT_ADDITIONAL"}
          onPress={() => setForm({ ...form, emergency: { ...form.emergency, approach: "CONTACT_ADDITIONAL" } })}
        />
      </View>
      <TextField label="Additional person" value={form.emergency.extra_name ?? ""} onChangeText={(extra_name) => setForm({ ...form, emergency: { ...form.emergency, extra_name } })} />
      <PhoneField label="Additional mobile" value={form.emergency.extra_phone} onChange={(extra_phone) => setForm({ ...form, emergency: { ...form.emergency, extra_phone } })} error={errors.extra_phone} />
    </Card>
  );
}

function MedicalStep({ form, setForm, errors }: StepProps) {
  const { colors } = useTheme();
  const medical = form.medical;
  const toggle = (condition: string) => {
    const conditions = medical.conditions.includes(condition)
      ? medical.conditions.filter((item) => item !== condition)
      : [...medical.conditions, condition];
    setForm({ ...form, medical: { ...medical, conditions } });
  };
  return (
    <Card style={styles.gap}>
      <Text style={[styles.section, { color: colors.ink }]}>Existing medical conditions</Text>
      <View style={styles.chips}>
        {CONDITIONS.map((condition) => (
          <Chip key={condition} label={condition} selected={medical.conditions.includes(condition)} onPress={() => toggle(condition)} />
        ))}
      </View>
      <TextField label="Other conditions" value={medical.other_conditions ?? ""} onChangeText={(other_conditions) => setForm({ ...form, medical: { ...medical, other_conditions } })} />
      <Text style={[styles.section, { color: colors.ink }]}>Mobility</Text>
      <View style={styles.chips}>
        {["Good", "Fair", "Poor", "Very poor", "Immobile"].map((mobility) => (
          <Chip key={mobility} label={mobility} selected={medical.mobility === mobility} onPress={() => setForm({ ...form, medical: { ...medical, mobility } })} />
        ))}
      </View>
      <TextField label="Allergies" value={medical.allergies ?? ""} onChangeText={(allergies) => setForm({ ...form, medical: { ...medical, allergies } })} />
      <MedicationTable
        rows={medical.medication_list ?? legacyMedication(medical.medications)}
        onChange={(rows) =>
          setForm({ ...form, medical: { ...medical, medication_list: rows, medications: summarizeMedication(rows) } })
        }
        error={errors.medications}
      />
      <Chip label={`Regular medical supervision: ${medical.regular_supervision ? "Yes" : "No"}`} selected={Boolean(medical.regular_supervision)} onPress={() => setForm({ ...form, medical: { ...medical, regular_supervision: !medical.regular_supervision } })} />
      <Chip label={`Physiotherapy: ${medical.physiotherapy ? "Yes" : "No"}`} selected={Boolean(medical.physiotherapy)} onPress={() => setForm({ ...form, medical: { ...medical, physiotherapy: !medical.physiotherapy } })} />
      <Chip label={`Regular aaya: ${medical.aaya ? "Yes" : "No"}`} selected={Boolean(medical.aaya)} onPress={() => setForm({ ...form, medical: { ...medical, aaya: !medical.aaya } })} />
    </Card>
  );
}

function HealthcareStep({ form, setForm }: StepProps) {
  const healthcare = form.healthcare;
  const set = (patch: Partial<typeof healthcare>) => setForm({ ...form, healthcare: { ...healthcare, ...patch } });
  return (
    <Card style={styles.gap}>
      <TextField label="Primary treating doctor" value={healthcare.primary_doctor ?? ""} onChangeText={(primary_doctor) => set({ primary_doctor })} />
      <TextField label="Speciality" value={healthcare.primary_speciality ?? ""} onChangeText={(primary_speciality) => set({ primary_speciality })} />
      <TextField label="Hospital / clinic" value={healthcare.primary_hospital ?? ""} onChangeText={(primary_hospital) => set({ primary_hospital })} />
      <TextField label="Doctor contact" value={healthcare.primary_contact ?? ""} onChangeText={(primary_contact) => set({ primary_contact })} keyboardType="phone-pad" helper="Clinic landlines are fine here, so this is not limited to 10 digits." />
      <TextField label="Preferred hospital" value={healthcare.preferred_hospital ?? ""} onChangeText={(preferred_hospital) => set({ preferred_hospital })} />
      <Chip label={`Health insurance: ${healthcare.insurance ? "Yes" : "No"}`} selected={Boolean(healthcare.insurance)} onPress={() => set({ insurance: !healthcare.insurance })} />
      <TextField label="Insurer" value={healthcare.insurer ?? ""} onChangeText={(insurer) => set({ insurer })} />
      <TextField label="Policy number" value={healthcare.policy_number ?? ""} onChangeText={(policy_number) => set({ policy_number })} />
    </Card>
  );
}

function FinalStep({
  form,
  setForm,
  errors,
  workers,
}: StepProps & { workers: { user_id: string; name: string }[] }) {
  const { colors } = useTheme();
  const family = form.family_updates;
  const consents = form.consents;
  const toggleDoc = (document: string) => {
    const documents = consents.documents.includes(document)
      ? consents.documents.filter((item) => item !== document)
      : [...consents.documents, document];
    setForm({ ...form, consents: { ...consents, documents } });
  };
  return (
    <Card style={styles.gap}>
      <Text style={[styles.section, { color: colors.ink }]}>Section F — family updates (optional)</Text>
      <Text style={[styles.copy, { color: colors.inkMuted }]}>
        Leave the family fields blank to skip creating a family login. It can be added later by editing the member.
      </Text>
      <TextField label="Family member name" value={family.name ?? ""} onChangeText={(name) => setForm({ ...form, family_updates: { ...family, name } })} error={errors.family_name} />
      <TextField label="Relationship" value={family.relationship ?? ""} onChangeText={(relationship) => setForm({ ...form, family_updates: { ...family, relationship } })} />
      <PhoneField label="Mobile / WhatsApp" value={family.mobile} onChange={(mobile) => setForm({ ...form, family_updates: { ...family, mobile } })} error={errors.family_mobile} />
      <TextField label="Email" value={family.email ?? ""} onChangeText={(email) => setForm({ ...form, family_updates: { ...family, email } })} keyboardType="email-address" error={errors.family_email} />
      <Chip
        label={family.create_login ? "Create / link family login: Yes" : "Create family login: No"}
        selected={Boolean(family.create_login)}
        onPress={() => setForm({ ...form, family_updates: { ...family, create_login: !family.create_login } })}
      />
      <Text style={[styles.section, { color: colors.ink }]}>Assign Care Giver</Text>
      <View style={styles.chips}>
        {workers.map((worker) => (
          <Chip
            key={worker.user_id}
            label={worker.name}
            selected={consents.assign_worker_id === worker.user_id}
            onPress={() =>
              setForm({
                ...form,
                consents: {
                  ...consents,
                  assign_worker_id: consents.assign_worker_id === worker.user_id ? undefined : worker.user_id,
                },
              })
            }
          />
        ))}
      </View>
      <Text style={[styles.section, { color: colors.ink }]}>Section K — documents received</Text>
      <View style={styles.chips}>
        {DOCUMENTS.map((document) => (
          <Chip key={document} label={document} selected={consents.documents.includes(document)} onPress={() => toggleDoc(document)} />
        ))}
      </View>
      <Chip
        label={consents.payment_acknowledged ? "Section H payment terms: acknowledged" : "Acknowledge Section H payment terms"}
        selected={consents.payment_acknowledged}
        onPress={() => setForm({ ...form, consents: { ...consents, payment_acknowledged: !consents.payment_acknowledged } })}
      />
      <Chip
        label={consents.recipient_declared ? "Section J declaration: signed" : "Confirm Section J Care Recipient declaration"}
        selected={consents.recipient_declared}
        onPress={() => setForm({ ...form, consents: { ...consents, recipient_declared: !consents.recipient_declared } })}
      />
      {errors.consents ? <Text style={[styles.fieldError, { color: colors.danger }]}>{errors.consents}</Text> : null}
      <Text style={[styles.copy, { color: colors.inkMuted }]}>
        Review: {form.recipient.full_name || "Unnamed"} · mobile {form.recipient.mobile || "missing"} · {form.office.plan} {form.office.recipient_type} · {form.recipient.address || "No address"}
      </Text>
      <Text style={[styles.copy, { color: colors.inkMuted }]}>
        The family WhatsApp on this page creates the family login. The number that must be unique is the Care Recipient mobile from Section A. If that person is already on Members, do not submit again.
      </Text>
    </Card>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, { backgroundColor: selected ? colors.blue : colors.white, borderColor: colors.blue }]}
    >
      <Text style={{ color: selected ? colors.white : colors.blue, fontSize: 16, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  kicker: { fontFamily, fontSize: 16, fontWeight: "800" },
  title: { fontFamily, fontSize: type.title, fontWeight: "800" },
  progress: { fontFamily, fontSize: 16 },
  track: { height: 8, borderRadius: 99, overflow: "hidden" },
  trackFill: { height: 8 },
  section: { fontFamily, fontSize: 20, fontWeight: "800" },
  copy: { fontFamily, fontSize: type.body, lineHeight: 26 },
  error: { fontFamily, fontSize: 16, lineHeight: 22 },
  fieldError: { fontFamily, fontSize: 15, lineHeight: 20 },
  gap: { gap: space.md },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 2, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 },
  actions: { gap: space.sm },
  group: { gap: 8 },
  groupLabel: { fontFamily, fontSize: type.label, fontWeight: "600" },
  pair: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  half: { flex: 1, minWidth: 0 },
  unit: { fontFamily, fontSize: 16 },
  hint: { fontFamily, fontSize: 14, lineHeight: 20 },
  stack: { gap: space.md },
  sectionHead: { gap: 2 },
  chipLabel: { fontFamily, fontSize: type.label, fontWeight: "600" },
  banner: { borderWidth: 1, borderRadius: 8, padding: 14, gap: 10 },
  bannerText: { fontFamily, fontSize: 16, lineHeight: 22 },
  bannerActions: { gap: 8 },
  doneCard: { gap: 12 },
  doneTitle: { fontFamily, fontSize: 24, fontWeight: "800" },
});
