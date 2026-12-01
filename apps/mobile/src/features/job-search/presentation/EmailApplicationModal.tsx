import { Ionicons } from "@expo/vector-icons";
import { getDocumentAsync } from "expo-document-picker";
import * as MailComposer from "expo-mail-composer";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "@/lib/theme";

import { t } from "../../../i18n";
import {
  areValidRecipients,
  buildApplicationDraft,
  parseRecipients,
  type ApplyTarget,
} from "../domain/apply";
import { copyWithOriginalName } from "../domain/attachment";

interface EmailApplicationModalProps {
  job: ApplyTarget;
  applicantName: string | null;
  isTracked: boolean;
  trackError: string | null;
  onTrack: () => void;
  onClose: () => void;
}

interface Attachment {
  name: string;
  uri: string;
}

// The draft is only handed to the user's mail app: the user reviews it there and
// sends it. The app never sends anything and cannot tell whether it was sent.
export default function EmailApplicationModal({
  job,
  applicantName,
  isTracked,
  trackError,
  onTrack,
  onClose,
}: EmailApplicationModalProps) {
  const { theme } = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();

  const [draft] = useState(() => buildApplicationDraft(job, applicantName));
  const [to, setTo] = useState(job.contactEmails[0] ?? "");
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);

  async function handleAttach() {
    setError(null);
    try {
      const result = await getDocumentAsync({
        type: [
          "application/pdf",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "text/plain",
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      const asset = result.canceled ? undefined : result.assets[0];
      if (asset !== undefined) {
        const uri = await copyWithOriginalName(asset.uri, asset.name);
        setAttachment({ name: asset.name, uri });
      }
    } catch {
      setError(t("apply.attachError"));
    }
  }

  async function handleOpenMail() {
    const recipients = parseRecipients(to);
    if (!areValidRecipients(recipients)) {
      setError(t("apply.invalidEmail"));
      return;
    }
    setError(null);
    try {
      if (!(await MailComposer.isAvailableAsync())) {
        setError(t("apply.noMailApp"));
        return;
      }
      await MailComposer.composeAsync({
        recipients,
        subject,
        body,
        attachments: attachment === null ? [] : [attachment.uri],
      });
      setOpened(true);
    } catch {
      setError(t("apply.mailError"));
    }
  }

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.background, borderColor: colors.border, color: colors.textPrimary },
  ];

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel={t("apply.close")}
        />
        <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 20 }]}
          >
            <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
              {t("apply.emailTitle")}
            </Text>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              {job.contactEmails.length > 0 ? t("apply.emailFound") : t("apply.emailMissing")}
            </Text>

            <Text style={[styles.label, { color: colors.textSecondary }]}>{t("apply.to")}</Text>
            <TextInput
              value={to}
              onChangeText={setTo}
              accessibilityLabel={t("apply.to")}
              placeholder={t("apply.toPlaceholder")}
              placeholderTextColor={colors.textDisabled}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              style={inputStyle}
            />
            {job.contactEmails.length > 1 && (
              <View style={styles.chipRow}>
                {job.contactEmails.map((email) => (
                  <Pressable
                    key={email}
                    accessibilityRole="button"
                    accessibilityLabel={t("apply.useAddress", { email })}
                    accessibilityState={{ selected: to === email }}
                    onPress={() => setTo(email)}
                    style={[
                      styles.chip,
                      { borderColor: to === email ? colors.primary : colors.border },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: colors.textPrimary }]}>{email}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              {t("apply.subject")}
            </Text>
            <TextInput
              value={subject}
              onChangeText={setSubject}
              accessibilityLabel={t("apply.subject")}
              style={inputStyle}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              {t("apply.message")}
            </Text>
            <TextInput
              value={body}
              onChangeText={setBody}
              accessibilityLabel={t("apply.message")}
              multiline
              style={[...inputStyle, styles.bodyInput]}
            />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("apply.attach")}
              onPress={() => void handleAttach()}
              style={[styles.secondaryButton, { backgroundColor: colors.surfaceRaised }]}
            >
              <Ionicons name="attach" size={18} color={colors.primaryStrong} />
              <Text
                style={[styles.secondaryText, { color: colors.primaryStrong }]}
                numberOfLines={1}
              >
                {attachment === null ? t("apply.attach") : attachment.name}
              </Text>
            </Pressable>
            {attachment === null && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                {t("apply.noAttachment")}
              </Text>
            )}

            {error !== null && (
              <View
                style={[styles.notice, { backgroundColor: colors.danger }]}
                accessibilityRole="alert"
              >
                <Text style={[styles.noticeText, { color: colors.onDanger }]}>{error}</Text>
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("apply.openMail")}
              onPress={() => void handleOpenMail()}
              style={[styles.primaryButton, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.primaryText, { color: colors.onPrimary }]}>
                {t("apply.openMail")}
              </Text>
            </Pressable>

            {opened && (
              <View style={styles.followUp}>
                <Text style={[styles.hint, { color: colors.textSecondary }]}>
                  {t("apply.sentQuestion")}
                </Text>
                {trackError !== null && (
                  <Text style={[styles.hint, { color: colors.danger }]} accessibilityRole="alert">
                    {trackError}
                  </Text>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isTracked ? t("apply.tracked") : t("apply.track")}
                  accessibilityState={{ disabled: isTracked }}
                  disabled={isTracked}
                  onPress={onTrack}
                  style={[styles.secondaryButton, { backgroundColor: colors.surfaceRaised }]}
                >
                  <Text style={[styles.secondaryText, { color: colors.primaryStrong }]}>
                    {isTracked ? t("apply.tracked") : t("apply.track")}
                  </Text>
                </Pressable>
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("apply.close")}
              onPress={onClose}
              style={styles.closeButton}
            >
              <Text style={[styles.secondaryText, { color: colors.textSecondary }]}>
                {t("apply.close")}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  sheet: {
    maxHeight: "90%",
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  content: {
    padding: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: "800",
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    marginTop: 14,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  bodyInput: {
    minHeight: 170,
    textAlignVertical: "top",
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: {
    fontSize: 13,
  },
  primaryButton: {
    marginTop: 16,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
  },
  primaryText: {
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 14,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  notice: {
    marginTop: 14,
    borderRadius: 12,
    padding: 12,
  },
  noticeText: {
    fontSize: 14,
    lineHeight: 20,
  },
  followUp: {
    marginTop: 8,
  },
  closeButton: {
    marginTop: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
});
