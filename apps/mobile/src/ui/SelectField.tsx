import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme/ThemeContext";
import { fontFamily, type } from "../theme/tokens";

interface SelectFieldProps {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
}

// Dropdown that looks like TextField. Works on web and phones with no extra packages.
export function SelectField({ label, value, options, onChange, placeholder = "Select", error }: SelectFieldProps) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);

  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || placeholder}`}
        onPress={() => setOpen(true)}
        style={[styles.field, { borderColor: error ? colors.danger : "#C5D4E4", backgroundColor: "#EAF2FA" }]}
      >
        <Text style={[styles.value, { color: value ? colors.ink : colors.inkMuted }]}>{value || placeholder}</Text>
        <Ionicons name="chevron-down" size={20} color={colors.inkMuted} />
      </Pressable>
      {error ? <Text style={[styles.meta, { color: colors.danger }]}>{error}</Text> : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.white }]} onPress={() => {}}>
            <Text style={[styles.sheetTitle, { color: colors.ink }]}>{label}</Text>
            <ScrollView>
              {options.map((option) => {
                const selected = option === value;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => choose(option)}
                    style={[styles.option, { borderBottomColor: colors.line }, selected && { backgroundColor: colors.blueSoft }]}
                  >
                    <Text style={[styles.optionText, { color: colors.ink }]}>{option}</Text>
                    {selected ? <Ionicons name="checkmark" size={22} color={colors.blue} /> : null}
                  </Pressable>
                );
              })}
              {value ? (
                <Pressable accessibilityRole="button" onPress={() => choose("")} style={styles.option}>
                  <Text style={[styles.optionText, { color: colors.inkMuted }]}>Clear selection</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch", width: "100%", gap: 8 },
  label: { fontFamily, fontSize: type.label, fontWeight: "600" },
  field: {
    alignSelf: "stretch",
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  value: { fontFamily, fontSize: 16, flex: 1 },
  meta: { fontFamily, fontSize: 15, lineHeight: 20 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10, 37, 64, 0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  sheet: { width: "100%", maxWidth: 420, maxHeight: "70%", borderRadius: 8, paddingVertical: 8 },
  sheetTitle: { fontFamily, fontSize: 20, fontWeight: "700", paddingHorizontal: 20, paddingVertical: 12 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  optionText: { fontFamily, fontSize: 18 },
});
