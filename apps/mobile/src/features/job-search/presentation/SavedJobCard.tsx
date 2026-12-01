import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import type { useTheme } from "@/lib/theme";

import { t } from "../../../i18n";
import type { ApplyTarget } from "../domain/apply";
import ApplyActions, { type ApplyHandlers } from "./ApplyActions";

interface SavedJobCardProps extends ApplyHandlers {
  job: ApplyTarget;
  colors: ReturnType<typeof useTheme>["theme"]["colors"];
  isPreparingEmail: boolean;
  isRemoving: boolean;
  onRemove: () => void;
}

export default function SavedJobCard({
  job,
  colors,
  isRemoving,
  onRemove,
  ...actions
}: SavedJobCardProps) {
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={2}>
        {job.title}
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={1}>
        {[job.company, job.source].filter((part) => part !== "").join(" · ")}
      </Text>
      <ApplyActions job={job} colors={colors} {...actions} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("apply.removeFor", { title: job.title })}
        accessibilityState={{ busy: isRemoving }}
        disabled={isRemoving}
        onPress={onRemove}
        style={styles.remove}
      >
        {isRemoving ? (
          <ActivityIndicator color={colors.danger} />
        ) : (
          <Text style={[styles.removeText, { color: colors.danger }]}>{t("apply.remove")}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
  },
  meta: {
    fontSize: 13,
    fontWeight: "500",
  },
  remove: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  removeText: {
    fontSize: 14,
    fontWeight: "700",
  },
});
