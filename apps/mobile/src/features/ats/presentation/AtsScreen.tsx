import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { ApiClient } from "@/services/api";
import {
  ApiError,
  type AtsCheckItem,
  type AtsCheckResponse,
  type AtsKeywordResponse,
  type ResumeResponse,
} from "@/services/contract";
import ScoreRing from "@/ui/ScoreRing";
import ScreenHeader from "@/ui/ScreenHeader";

import { t } from "../../../i18n";
import { useScrollTop } from "@/ui/useScrollTop";

const MAX_JD_CHARS = 50_000;
// Matches the API: shorter text cannot be a job description.
const MIN_JD_CHARS = 30;

type CheckState =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "success"; data: AtsCheckResponse };

type KeywordState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; data: AtsKeywordResponse };

const STATUS_STYLE = {
  pass: { icon: "checkmark-circle", color: "success", label: "ats.statusPass" },
  warn: { icon: "alert-circle", color: "warning", label: "ats.statusWarn" },
  fail: { icon: "close-circle", color: "danger", label: "ats.statusFail" },
} as const;

const apiClient = new ApiClient();

export default function AtsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const scrollTopRef = useScrollTop<ScrollView>();
  const { colors } = theme;
  const { session, guestId, status: authStatus, handleUnauthorized } = useAuth();
  const isGuest = authStatus === "guest";
  const accessToken = isGuest ? undefined : session?.access_token;
  const guest = isGuest ? (guestId ?? undefined) : undefined;

  const [resumes, setResumes] = useState<ResumeResponse[]>([]);
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckState>({ status: "loading" });
  const [jobDescription, setJobDescription] = useState("");
  const [keywords, setKeywords] = useState<KeywordState>({ status: "idle" });
  // Only the newest request may update the screen when the resume changes.
  const checkRequest = useRef(0);
  const keywordRequest = useRef(0);
  const selected = useRef<string | null>(null);

  const messageFor = useCallback(
    (err: unknown, fallback: string): string => {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          void handleUnauthorized();
        }
        return err.message;
      }
      return fallback;
    },
    [handleUnauthorized],
  );

  const runCheck = useCallback(
    async (id: string) => {
      const request = ++checkRequest.current;
      setCheck({ status: "loading" });
      try {
        const data = await apiClient.checkAts(accessToken, id, guest);
        if (request === checkRequest.current) {
          setCheck({ status: "success", data });
        }
      } catch (err) {
        if (request === checkRequest.current) {
          setCheck({ status: "error", message: messageFor(err, t("ats.checkError")) });
        }
      }
    },
    [accessToken, guest, messageFor],
  );

  const choose = useCallback(
    (id: string) => {
      if (selected.current !== id) {
        selected.current = id;
        keywordRequest.current += 1;
        setKeywords({ status: "idle" });
      }
      setResumeId(id);
      void runCheck(id);
    },
    [runCheck],
  );

  // Runs again every time the screen is opened, so an edited resume is re-checked.
  const load = useCallback(async () => {
    if (accessToken === undefined && guest === undefined) {
      void handleUnauthorized();
      return;
    }
    try {
      const items = await apiClient.listResumes(accessToken, guest);
      setResumes(items);
      const current = items.find((item) => item.id === selected.current) ?? items[0];
      if (current === undefined) {
        setCheck({ status: "empty" });
        return;
      }
      choose(current.id);
    } catch (err) {
      setCheck({ status: "error", message: messageFor(err, t("ats.checkError")) });
    }
  }, [accessToken, guest, handleUnauthorized, choose, messageFor]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function handleKeywords() {
    const text = jobDescription.trim();
    if (resumeId === null || text.length < MIN_JD_CHARS) {
      return;
    }
    const request = ++keywordRequest.current;
    setKeywords({ status: "loading" });
    try {
      const data = await apiClient.checkAtsKeywords(accessToken, resumeId, text, guest);
      if (request === keywordRequest.current) {
        setKeywords({ status: "success", data });
      }
    } catch (err) {
      if (request === keywordRequest.current) {
        setKeywords({ status: "error", message: messageFor(err, t("ats.keywordError")) });
      }
    }
  }

  const tooShort = jobDescription.trim().length < MIN_JD_CHARS;
  const keywordDisabled = keywords.status === "loading" || resumeId === null || tooShort;
  const card = [styles.card, { backgroundColor: colors.surface, borderColor: colors.border }];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.container}>
        <ScrollView
          ref={scrollTopRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <ScreenHeader
            eyebrow={t("ats.eyebrow")}
            title={t("ats.title")}
            subtitle={t("ats.subtitle")}
            onBack={() => router.back()}
          />

          {resumes.length > 0 && (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                {t("ats.resumeLabel")}
              </Text>
              <View style={styles.chipRow}>
                {resumes.map((resume) => {
                  const isSelected = resume.id === resumeId;
                  return (
                    <Pressable
                      key={resume.id}
                      accessibilityRole="button"
                      accessibilityLabel={t("ats.useResume", { title: resume.title })}
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => choose(resume.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.surface,
                          borderColor: isSelected ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: isSelected ? colors.onPrimary : colors.textPrimary },
                        ]}
                      >
                        {resume.title}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}

          {check.status === "loading" && (
            <ActivityIndicator
              size="large"
              color={colors.primary}
              style={styles.spinner}
              accessibilityLabel={t("ats.checking")}
            />
          )}

          {check.status === "empty" && (
            <View style={card}>
              <Text style={[styles.body, { color: colors.textPrimary }]}>{t("ats.noResume")}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("ats.importResume")}
                onPress={() => router.push("/resume")}
                style={[styles.button, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.buttonText, { color: colors.onPrimary }]}>
                  {t("ats.importResume")}
                </Text>
              </Pressable>
            </View>
          )}

          {check.status === "error" && (
            <View style={card} accessibilityRole="alert">
              <Text style={[styles.body, { color: colors.danger }]}>{check.message}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("ats.retry")}
                onPress={() => void load()}
                style={[styles.button, { backgroundColor: colors.surfaceRaised }]}
              >
                <Text style={[styles.buttonText, { color: colors.primaryStrong }]}>
                  {t("ats.retry")}
                </Text>
              </Pressable>
            </View>
          )}

          {check.status === "success" && (
            <>
              <View style={[...card, styles.scoreCard]}>
                <ScoreRing score={check.data.score} size={130} label={t("ats.scoreLabel")} />
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  {t("ats.scoreCaption")}
                </Text>
                <Text style={[styles.note, { color: colors.textSecondary }]}>
                  {t("ats.disclaimer")}
                </Text>
              </View>

              <View style={card}>
                {check.data.checks.map((item) => (
                  <CheckRow key={item.id} item={item} colors={colors} />
                ))}
              </View>

              <View style={card}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  {t("ats.keywordTitle")}
                </Text>
                <Text style={[styles.note, { color: colors.textSecondary }]}>
                  {t("ats.keywordHint")}
                </Text>
                <TextInput
                  value={jobDescription}
                  onChangeText={setJobDescription}
                  accessibilityLabel={t("ats.jobDescription")}
                  placeholder={t("ats.jobDescriptionPlaceholder")}
                  placeholderTextColor={colors.textDisabled}
                  multiline
                  maxLength={MAX_JD_CHARS}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                {tooShort && jobDescription.trim() !== "" && (
                  <Text style={[styles.note, { color: colors.textSecondary }]}>
                    {t("ats.tooShort", { min: MIN_JD_CHARS })}
                  </Text>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("ats.keywordButton")}
                  accessibilityState={{ disabled: keywordDisabled }}
                  disabled={keywordDisabled}
                  onPress={() => void handleKeywords()}
                  style={[
                    styles.button,
                    { backgroundColor: colors.primary },
                    keywordDisabled && styles.disabled,
                  ]}
                >
                  {keywords.status === "loading" ? (
                    <ActivityIndicator
                      color={colors.onPrimary}
                      accessibilityLabel={t("ats.keywordChecking")}
                    />
                  ) : (
                    <Text style={[styles.buttonText, { color: colors.onPrimary }]}>
                      {t("ats.keywordButton")}
                    </Text>
                  )}
                </Pressable>

                {keywords.status === "error" && (
                  <Text style={[styles.body, { color: colors.danger }]} accessibilityRole="alert">
                    {keywords.message}
                  </Text>
                )}

                {keywords.status === "success" && (
                  <View style={styles.results}>
                    <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                      {t("ats.coverage", { percent: keywords.data.coverage })}
                    </Text>
                    <KeywordList
                      title={t("ats.matched")}
                      words={keywords.data.matched}
                      color={colors.success}
                      colors={colors}
                    />
                    <KeywordList
                      title={t("ats.missing")}
                      words={keywords.data.missing}
                      color={colors.warning}
                      colors={colors}
                    />
                    <Text style={[styles.note, { color: colors.textSecondary }]}>
                      {t("ats.keywordNote")}
                    </Text>
                  </View>
                )}
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

type Colors = ReturnType<typeof useTheme>["theme"]["colors"];

function CheckRow({ item, colors }: { item: AtsCheckItem; colors: Colors }) {
  const style = STATUS_STYLE[item.status];
  return (
    <View
      style={styles.checkRow}
      accessible
      accessibilityLabel={`${item.label}: ${t(style.label)}. ${item.detail}`}
    >
      <Ionicons name={style.icon} size={22} color={colors[style.color]} />
      <View style={styles.checkText}>
        <Text style={[styles.checkLabel, { color: colors.textPrimary }]}>
          {item.label} · {t(style.label)}
        </Text>
        <Text style={[styles.note, { color: colors.textSecondary }]}>{item.detail}</Text>
      </View>
    </View>
  );
}

function KeywordList({
  title,
  words,
  color,
  colors,
}: {
  title: string;
  words: string[];
  color: string;
  colors: Colors;
}) {
  return (
    <View>
      <Text style={[styles.label, { color: colors.textSecondary }]}>
        {title} ({words.length})
      </Text>
      <View style={styles.chipRow}>
        {words.length === 0 && (
          <Text style={[styles.note, { color: colors.textSecondary }]}>{t("ats.none")}</Text>
        )}
        {words.map((word) => (
          <View key={word} style={[styles.keyword, { borderColor: color }]}>
            <Text style={[styles.chipText, { color: colors.textPrimary }]}>{word}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 48,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    marginTop: 4,
    marginBottom: 8,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: 9999,
    paddingHorizontal: 16,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
  },
  spinner: {
    marginTop: 32,
  },
  card: {
    marginTop: 16,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  scoreCard: {
    alignItems: "center",
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
  },
  checkRow: {
    flexDirection: "row",
    gap: 10,
  },
  checkText: {
    flex: 1,
    gap: 2,
  },
  checkLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  input: {
    minHeight: 130,
    maxHeight: 260,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    textAlignVertical: "top",
  },
  button: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.5,
  },
  results: {
    gap: 10,
  },
  keyword: {
    borderWidth: 1,
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});
