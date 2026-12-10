import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import type { MedicationEntry } from "@daya/shared";
import { useTheme } from "../theme/ThemeContext";
import { fontFamily, type } from "../theme/tokens";

interface MedicationTableProps {
  rows: MedicationEntry[];
  onChange: (rows: MedicationEntry[]) => void;
  error?: string;
}

const BLANK: MedicationEntry = { name: "", dose: "", frequency: "" };

const COLUMNS: { key: keyof MedicationEntry; title: string; placeholder: string; flex: number }[] = [
  { key: "name", title: "Medicine name", placeholder: "e.g. Metformin", flex: 2 },
  { key: "dose", title: "Dose", placeholder: "e.g. 500 mg", flex: 1 },
  { key: "frequency", title: "Frequency", placeholder: "e.g. Twice daily", flex: 1.3 },
];

// Table of current medicines: one row per medicine with Name, Dose and Frequency columns.
// On narrow screens each row turns into a small card so nothing gets squeezed.
export function MedicationTable({ rows, onChange, error }: MedicationTableProps) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= 640;
  const shown = rows.length ? rows : [BLANK];

  const update = (index: number, patch: Partial<MedicationEntry>) =>
    onChange(shown.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const remove = (index: number) => onChange(shown.filter((_, i) => i !== index));
  const add = () => onChange([...shown, { ...BLANK }]);

  const inputStyle = [styles.input, { color: colors.ink }];

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.ink }]}>Current medication</Text>

      <View style={[styles.table, { borderColor: colors.line }]}>
        {wide ? (
          <View style={[styles.headRow, { backgroundColor: colors.blueSoft, borderBottomColor: colors.line }]}>
            {COLUMNS.map((column) => (
              <Text key={column.key} style={[styles.headCell, { flex: column.flex, color: colors.ink }]}>
                {column.title}
              </Text>
            ))}
            <View style={styles.actionCell} />
          </View>
        ) : null}

        {shown.map((row, index) => (
          <View
            key={index}
            style={[
              wide ? styles.row : styles.cardRow,
              index > 0 && { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
            ]}
          >
            {COLUMNS.map((column) => (
              <View key={column.key} style={wide ? { flex: column.flex, minWidth: 0 } : styles.stackedCell}>
                {wide ? null : <Text style={[styles.cellLabel, { color: colors.inkMuted }]}>{column.title}</Text>}
                <TextInput
                  accessibilityLabel={`${column.title}, row ${index + 1}`}
                  value={row[column.key]}
                  onChangeText={(text) => update(index, { [column.key]: text })}
                  placeholder={column.placeholder}
                  placeholderTextColor={colors.inkMuted}
                  style={inputStyle}
                />
              </View>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove row ${index + 1}`}
              onPress={() => remove(index)}
              style={wide ? styles.actionCell : styles.removeInline}
              hitSlop={6}
            >
              <Ionicons name="trash-outline" size={22} color={colors.danger} />
              {wide ? null : <Text style={[styles.removeText, { color: colors.danger }]}>Remove</Text>}
            </Pressable>
          </View>
        ))}
      </View>

      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        onPress={add}
        style={[styles.addButton, { borderColor: colors.blue }]}
      >
        <Ionicons name="add" size={22} color={colors.blue} />
        <Text style={[styles.addText, { color: colors.blue }]}>Add medicine</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch", gap: 10 },
  title: { fontFamily, fontSize: type.label, fontWeight: "600" },
  table: { borderWidth: 1, borderRadius: 6, overflow: "hidden", backgroundColor: "#FFFFFF" },
  headRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 10, gap: 10, borderBottomWidth: 1 },
  headCell: { fontFamily, fontSize: 15, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 8, gap: 10 },
  cardRow: { padding: 12, gap: 10 },
  stackedCell: { gap: 4 },
  cellLabel: { fontFamily, fontSize: 14, fontWeight: "600" },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#C5D4E4",
    backgroundColor: "#EAF2FA",
    borderRadius: 4,
    paddingHorizontal: 12,
    fontFamily,
    fontSize: 16,
  },
  actionCell: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  removeInline: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, alignSelf: "flex-start" },
  removeText: { fontFamily, fontSize: 15, fontWeight: "600" },
  error: { fontFamily, fontSize: 15, lineHeight: 20 },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 6,
    borderStyle: "dashed",
    backgroundColor: "#FFFFFF",
  },
  addText: { fontFamily, fontSize: 16, fontWeight: "700" },
});
