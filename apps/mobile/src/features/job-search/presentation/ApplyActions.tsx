import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import type { useTheme } from "@/lib/theme";

import { t } from "../../../i18n";
import { isWebUrl, type ApplyTarget } from "../domain/apply";

type Colors = ReturnType<typeof useTheme>["theme"]["colors"];

export interface ApplyHandlers {
  onApply: (job: ApplyTarget) => void;
  onEmail: (job: ApplyTarget) => void;
  onTrack: (job: ApplyTarget) => void;
}

interface ApplyActionsProps extends ApplyHandlers {
  job: ApplyTarget;
  colors: Colors;
  isTracked: boolean;
  isPreparingEmail: boolean;
}

export default function ApplyActions({
  job,
  colors,
  isTracked,
  isPreparingEmail,
  onApply,
  onEmail,
  onTrack,
}: ApplyActionsProps) {
  const canApply = isWebUrl(job.url);
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("apply.applyFor", { title: job.title })}
          accessibilityState={{ disabled: !canApply }}
          disabled={!canApply}
          onPress={() => onApply(job)}
          style={[styles.button, { backgroundColor: colors.primary }, !canApply && styles.disabled]}
        >
          <Ionicons name="open-outline" size={16} color={colors.onPrimary} />
          <Text style={[styles.text, { color: colors.onPrimary }]}>{t("apply.apply")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("apply.emailFor", { title: job.title })}
          accessibilityState={{ busy: isPreparingEmail }}
          disabled={isPreparingEmail}
          onPress={() => onEmail(job)}
          style={[styles.button, { backgroundColor: colors.surfaceRaised }]}
        >
          {isPreparingEmail ? (
            <ActivityIndicator size="small" color={colors.primaryStrong} />
          ) : (
            <Ionicons name="mail-outline" size={16} color={colors.primaryStrong} />
          )}
          <Text style={[styles.text, { color: colors.primaryStrong }]}>{t("apply.emailHr")}</Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isTracked ? t("apply.tracked") : t("apply.track")}
        accessibilityState={{ disabled: isTracked }}
        disabled={isTracked}
        onPress={() => onTrack(job)}
        style={styles.trackButton}
      >
        <Ionicons
          name={isTracked ? "checkmark-circle" : "add-circle-outline"}
          size={16}
          color={colors.textSecondary}
        />
        <Text style={[styles.text, { color: colors.textSecondary }]}>
          {isTracked ? t("apply.tracked") : t("apply.track")}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 4,
  },
  row: {
    flexDirection: "row",
    gap: 8,
  },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 8,
  },
  trackButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
  },
  text: {
    fontSize: 14,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.5,
  },
});
