import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme/ThemeContext";
import { fontFamily } from "../theme/tokens";
import { TextField } from "./TextField";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

function parseIso(value?: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value ?? "").trim());
  if (!match) return undefined;
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  const check = new Date(y, m, d);
  if (check.getFullYear() !== y || check.getMonth() !== m || check.getDate() !== d) return undefined;
  return { y, m, d };
}

interface DateFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  helper?: string;
  /** Earliest and latest year the calendar offers. Typing a date by hand is still allowed. */
  minYear?: number;
  maxYear?: number;
}

// Text field with a calendar button. Type YYYY-MM-DD or tap the calendar icon to pick a date.
export function DateField({ label, value, onChange, error, helper, minYear, maxYear }: DateFieldProps) {
  const { colors } = useTheme();
  const today = new Date();
  const todayY = today.getFullYear();
  const min = minYear ?? todayY - 110;
  const max = maxYear ?? todayY + 10;
  const selected = parseIso(value);

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"days" | "years">("days");
  const [view, setView] = useState({ y: todayY, m: today.getMonth() });

  const openPicker = () => {
    const baseYear = selected?.y ?? todayY;
    setView({
      y: Math.min(Math.max(baseYear, min), max),
      m: selected ? selected.m : today.getMonth(),
    });
    setMode("days");
    setOpen(true);
  };

  const pick = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  const shiftMonth = (delta: number) => {
    setView((current) => {
      let y = current.y;
      let m = current.m + delta;
      if (m < 0) {
        m = 11;
        y -= 1;
      } else if (m > 11) {
        m = 0;
        y += 1;
      }
      return y < min || y > max ? current : { y, m };
    });
  };

  const firstWeekday = new Date(view.y, view.m, 1).getDay();
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const years = Array.from({ length: Math.max(max - min + 1, 1) }, (_, i) => max - i);
  const todayInRange = todayY >= min && todayY <= max;

  return (
    <View style={styles.wrap}>
      <TextField
        label={label}
        value={value}
        onChangeText={(text) => onChange(text.replace(/[^\d-]/g, "").slice(0, 10))}
        placeholder="YYYY-MM-DD"
        helper={helper}
        error={error}
        accessory={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Pick ${label} from calendar`}
            onPress={openPicker}
            hitSlop={10}
          >
            <Ionicons name="calendar-outline" size={26} color={colors.blue} />
          </Pressable>
        }
      />

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.white }]} onPress={() => {}}>
            <Text style={[styles.sheetLabel, { color: colors.inkMuted }]}>{label}</Text>

            <View style={styles.header}>
              <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => shiftMonth(-1)} hitSlop={8} style={styles.arrow}>
                <Ionicons name="chevron-back" size={24} color={colors.blue} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Choose year"
                onPress={() => setMode(mode === "days" ? "years" : "days")}
                style={styles.titleButton}
              >
                <Text style={[styles.title, { color: colors.ink }]}>
                  {MONTHS[view.m]} {view.y}
                </Text>
                <Ionicons name={mode === "days" ? "chevron-down" : "chevron-up"} size={18} color={colors.blue} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => shiftMonth(1)} hitSlop={8} style={styles.arrow}>
                <Ionicons name="chevron-forward" size={24} color={colors.blue} />
              </Pressable>
            </View>

            {mode === "years" ? (
              <ScrollView style={styles.yearList} contentOffset={{ x: 0, y: Math.max(0, (max - view.y) * 48 - 96) }}>
                {years.map((year) => {
                  const active = year === view.y;
                  return (
                    <Pressable
                      key={year}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        setView((current) => ({ ...current, y: year }));
                        setMode("days");
                      }}
                      style={[styles.yearRow, active && { backgroundColor: colors.blueSoft }]}
                    >
                      <Text style={[styles.yearText, { color: active ? colors.blue : colors.ink }, active && styles.bold]}>{year}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <>
                <View style={styles.weekRow}>
                  {WEEKDAYS.map((day) => (
                    <Text key={day} style={[styles.weekday, { color: colors.inkMuted }]}>
                      {day}
                    </Text>
                  ))}
                </View>
                <View style={styles.grid}>
                  {cells.map((day, index) => {
                    if (day === null) return <View key={`blank-${index}`} style={styles.cell} />;
                    const isSelected = selected?.y === view.y && selected.m === view.m && selected.d === day;
                    const isToday = todayY === view.y && today.getMonth() === view.m && today.getDate() === day;
                    return (
                      <Pressable
                        key={day}
                        accessibilityRole="button"
                        accessibilityLabel={`${day} ${MONTHS[view.m]} ${view.y}`}
                        accessibilityState={{ selected: isSelected }}
                        onPress={() => pick(toIso(view.y, view.m, day))}
                        style={styles.cell}
                      >
                        <View
                          style={[
                            styles.dayCircle,
                            isSelected && { backgroundColor: colors.blue },
                            !isSelected && isToday && { borderColor: colors.blue, borderWidth: 2 },
                          ]}
                        >
                          <Text style={[styles.dayText, { color: isSelected ? colors.white : colors.ink }]}>{day}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}

            <View style={styles.footer}>
              {todayInRange ? (
                <Pressable accessibilityRole="button" onPress={() => pick(toIso(todayY, today.getMonth(), today.getDate()))} style={styles.footerButton}>
                  <Text style={[styles.footerText, { color: colors.blue }]}>Today</Text>
                </Pressable>
              ) : null}
              {value ? (
                <Pressable accessibilityRole="button" onPress={() => pick("")} style={styles.footerButton}>
                  <Text style={[styles.footerText, { color: colors.inkMuted }]}>Clear</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={styles.footerButton}>
                <Text style={[styles.footerText, { color: colors.inkMuted }]}>Close</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch", width: "100%" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10, 37, 64, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  sheet: { width: "100%", maxWidth: 360, borderRadius: 8, padding: 16 },
  sheetLabel: { fontFamily, fontSize: 14, marginBottom: 4 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  titleButton: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, justifyContent: "center" },
  title: { fontFamily, fontSize: 20, fontWeight: "700" },
  weekRow: { flexDirection: "row" },
  weekday: { fontFamily, width: "14.2857%", textAlign: "center", fontSize: 13, paddingVertical: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "14.2857%", height: 44, alignItems: "center", justifyContent: "center" },
  dayCircle: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  dayText: { fontFamily, fontSize: 16 },
  yearList: { height: 288 },
  yearRow: { height: 48, alignItems: "center", justifyContent: "center", borderRadius: 4 },
  yearText: { fontFamily, fontSize: 18 },
  bold: { fontWeight: "700" },
  footer: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 8 },
  footerButton: { minHeight: 44, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  footerText: { fontFamily, fontSize: 16, fontWeight: "700" },
});
