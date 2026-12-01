import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { ApiClient } from "@/services/api";
import { t } from "../../../i18n";
import { ApiError, type JobSearchResult, type SavedJobResponse } from "@/services/contract";

import type { ApplyTarget } from "../domain/apply";
import { appendNewResults } from "../domain/results";
import ApplyActions, { type ApplyHandlers } from "./ApplyActions";
import EmailApplicationModal from "./EmailApplicationModal";
import SavedJobCard from "./SavedJobCard";
import { useJobApplications } from "./useJobApplications";
import { useScrollTop } from "@/ui/useScrollTop";

type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "success";
      results: JobSearchResult[];
      nextCursor: string | null;
      // What these results were searched with; the fields may since have changed.
      query: string;
      location: string;
    };

const apiClient = new ApiClient();

export default function JobSearchScreen() {
  const { theme } = useTheme();
  const scrollTopRef = useScrollTop<FlatList<JobSearchResult | SavedJobResponse>>();
  const { colors } = theme;
  const { session, guestId, status: authStatus, handleUnauthorized } = useAuth();
  const insets = useSafeAreaInsets();

  const isGuest = authStatus === "guest";
  const accessToken = session?.access_token;

  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [searchState, setSearchState] = useState<SearchState>({ status: "idle" });
  const [view, setView] = useState<"results" | "saved">("results");
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Replies to a superseded search are ignored.
  const searchRequest = useRef(0);

  const jobs = useJobApplications({
    apiClient,
    accessToken: isGuest ? undefined : accessToken,
    guestId: isGuest && guestId !== null ? guestId : undefined,
    onUnauthorized: handleUnauthorized,
  });
  const { load: loadSaved } = jobs;
  const savedItems = jobs.saved.status === "success" ? jobs.saved.items : [];
  const savedIds = new Set(savedItems.map((item) => item.job_id));
  const handlers: ApplyHandlers = {
    onApply: (job) => void jobs.apply(job),
    onEmail: (job) => void jobs.startEmail(job),
  };

  useFocusEffect(
    useCallback(() => {
      void loadSaved();
    }, [loadSaved]),
  );

  function fetchPage(what: string, where: string, cursor?: string) {
    return apiClient.searchJobs(
      isGuest ? undefined : accessToken,
      what,
      where !== "" ? where : undefined,
      undefined,
      1,
      20,
      isGuest && guestId !== null ? guestId : undefined,
      cursor,
    );
  }

  // Returns the message to show, or null when the session has ended.
  function searchFailure(err: unknown): string | null {
    if (err instanceof ApiError && err.status === 401) {
      void handleUnauthorized();
      return null;
    }
    return err instanceof Error ? err.message : t("jobSearch.error");
  }

  async function handleSearch() {
    const what = query.trim();
    const where = location.trim();
    if (what === "") {
      return;
    }
    Keyboard.dismiss();
    const request = ++searchRequest.current;
    setMoreError(null);
    setLoadingMore(false);
    // A new search shows only the button's loader.
    setSearchState({ status: "loading" });
    try {
      const response = await fetchPage(what, where);
      if (request === searchRequest.current) {
        setSearchState({
          status: "success",
          results: response.results,
          nextCursor: response.next_cursor ?? null,
          query: what,
          location: where,
        });
      }
    } catch (err) {
      const message = searchFailure(err);
      if (message !== null && request === searchRequest.current) {
        setSearchState({ status: "error", message });
      }
    }
  }

  async function handleLoadMore() {
    if (searchState.status !== "success" || searchState.nextCursor === null || loadingMore) {
      return;
    }
    const shown = searchState;
    const request = searchRequest.current;
    setMoreError(null);
    setLoadingMore(true);
    try {
      const response = await fetchPage(shown.query, shown.location, searchState.nextCursor);
      if (request === searchRequest.current) {
        setSearchState({
          ...shown,
          results: appendNewResults(shown.results, response.results),
          nextCursor: response.next_cursor ?? null,
        });
      }
    } catch (err) {
      const message = searchFailure(err);
      if (message !== null && request === searchRequest.current) {
        setMoreError(message);
      }
    } finally {
      if (request === searchRequest.current) {
        setLoadingMore(false);
      }
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    await loadSaved();
    setRefreshing(false);
  }

  function formatDate(dateStr: string | null): string | null {
    if (dateStr === null) {
      return null;
    }
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      if (diffDays === 0) {
        return "today";
      }
      if (diffDays === 1) {
        return "yesterday";
      }
      if (diffDays < 7) {
        return `${diffDays}d ago`;
      }
      if (diffDays < 30) {
        return `${Math.floor(diffDays / 7)}w ago`;
      }
      return `${Math.floor(diffDays / 30)}mo ago`;
    } catch {
      return dateStr;
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList<JobSearchResult | SavedJobResponse>
        ref={scrollTopRef}
        data={
          view === "saved"
            ? savedItems
            : searchState.status === "success"
              ? searchState.results
              : []
        }
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 12 }]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View>
            <Text style={[styles.eyebrow, { color: colors.primaryStrong }]}>
              {t("jobSearch.eyebrow")}
            </Text>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {t("jobSearch.title")}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {t("jobSearch.subtitle")}
            </Text>

            <View style={styles.viewRow}>
              {(["results", "saved"] as const).map((option) => {
                const selected = view === option;
                // No count until the list has loaded: "0" would be a false statement.
                const savedLabel =
                  jobs.saved.status === "success"
                    ? t("apply.savedTab", { count: savedItems.length })
                    : t("apply.savedTabPending");
                const label = option === "results" ? t("apply.searchTab") : savedLabel;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="tab"
                    accessibilityLabel={label}
                    accessibilityState={{ selected }}
                    onPress={() => setView(option)}
                    style={[
                      styles.viewTab,
                      {
                        backgroundColor: selected ? colors.primary : colors.surface,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.viewTabText,
                        { color: selected ? colors.onPrimary : colors.textPrimary },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {jobs.actionError !== null && (
              <View
                style={[styles.notice, { backgroundColor: colors.danger }]}
                accessibilityRole="alert"
              >
                <Text style={[styles.noticeText, { color: colors.onDanger }]}>
                  {jobs.actionError}
                </Text>
              </View>
            )}

            {view === "results" && (
              <View>
                <View style={styles.searchRow}>
                  <View
                    style={[
                      styles.searchInputWrap,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Ionicons
                      name="search"
                      size={18}
                      color={colors.textDisabled}
                      style={styles.searchIcon}
                    />
                    <TextInput
                      value={query}
                      onChangeText={setQuery}
                      onSubmitEditing={() => void handleSearch()}
                      returnKeyType="search"
                      accessibilityLabel={t("jobSearch.searchPlaceholder")}
                      placeholder={t("jobSearch.searchPlaceholder")}
                      placeholderTextColor={colors.textDisabled}
                      style={[styles.searchInput, { color: colors.textPrimary }]}
                    />
                  </View>
                </View>

                <View style={styles.locationRow}>
                  <View
                    style={[
                      styles.locationInputWrap,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Ionicons
                      name="location-outline"
                      size={18}
                      color={colors.textDisabled}
                      style={styles.searchIcon}
                    />
                    <TextInput
                      value={location}
                      onChangeText={setLocation}
                      onSubmitEditing={() => void handleSearch()}
                      returnKeyType="search"
                      accessibilityLabel={t("jobSearch.locationPlaceholder")}
                      placeholder={t("jobSearch.locationPlaceholder")}
                      placeholderTextColor={colors.textDisabled}
                      style={[styles.searchInput, { color: colors.textPrimary }]}
                    />
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Search jobs"
                  onPress={() => void handleSearch()}
                  disabled={searchState.status === "loading"}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    { backgroundColor: colors.primary },
                    pressed && styles.pressed,
                    searchState.status === "loading" && styles.disabled,
                  ]}
                >
                  {searchState.status === "loading" ? (
                    <ActivityIndicator color={colors.onPrimary} accessibilityLabel="Searching" />
                  ) : (
                    <Text style={[styles.primaryButtonLabel, { color: colors.onPrimary }]}>
                      {t("jobSearch.eyebrow")}
                    </Text>
                  )}
                </Pressable>

                {searchState.status === "error" && (
                  <View
                    style={[styles.notice, { backgroundColor: colors.danger }]}
                    accessibilityRole="alert"
                  >
                    <Text style={[styles.noticeText, { color: colors.onDanger }]}>
                      {searchState.message}
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          view === "saved" ? (
            <View style={styles.center}>
              {jobs.saved.status === "loading" ? (
                <ActivityIndicator
                  size="large"
                  color={colors.primary}
                  accessibilityLabel={t("apply.loadingSaved")}
                />
              ) : jobs.saved.status === "error" ? (
                <>
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                    {t("apply.savedError")}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("apply.retry")}
                    onPress={() => void loadSaved()}
                    style={[styles.retryButton, { backgroundColor: colors.surfaceRaised }]}
                  >
                    <Text style={[styles.secondaryButtonText, { color: colors.primaryStrong }]}>
                      {t("apply.retry")}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  {t("apply.noSaved")}
                </Text>
              )}
            </View>
          ) : searchState.status !== "success" ? null : (
            <View style={styles.center}>
              <Ionicons name="search-outline" size={48} color={colors.textDisabled} />
              <Text style={[styles.emptyText, { color: colors.textDisabled, marginTop: 12 }]}>
                {t("jobSearch.noResults")}
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          if ("job_id" in item) {
            const target: ApplyTarget = {
              jobId: item.job_id,
              title: item.job_title,
              company: item.company,
              source: item.source,
              url: item.url,
              contactEmails: jobs.contacts[item.job_id] ?? [],
            };
            return (
              <SavedJobCard
                job={target}
                colors={colors}
                isPreparingEmail={jobs.preparingId === item.job_id}
                isRemoving={jobs.removingId === item.job_id}
                onRemove={() => void jobs.remove(item.job_id)}
                {...handlers}
              />
            );
          }
          const target: ApplyTarget = {
            jobId: item.id,
            title: item.title,
            company: item.company ?? "",
            source: item.source,
            url: item.url ?? "",
            contactEmails: item.contact_emails ?? [],
          };
          return (
            <JobResultCard
              job={item}
              colors={colors}
              isSaved={savedIds.has(item.id)}
              isSaving={jobs.savingIds.has(item.id)}
              onSave={() => void jobs.save(target)}
              formatDate={formatDate}
              actions={
                <ApplyActions
                  job={target}
                  colors={colors}
                  isPreparingEmail={jobs.preparingId === item.id}
                  {...handlers}
                />
              }
            />
          );
        }}
        ListFooterComponent={
          view === "results" &&
          searchState.status === "success" &&
          searchState.nextCursor !== null ? (
            <View>
              {moreError !== null && (
                <View
                  style={[styles.notice, { backgroundColor: colors.danger }]}
                  accessibilityRole="alert"
                >
                  <Text style={[styles.noticeText, { color: colors.onDanger }]}>{moreError}</Text>
                </View>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Load more results"
                accessibilityState={{ busy: loadingMore }}
                disabled={loadingMore}
                onPress={() => void handleLoadMore()}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  { backgroundColor: colors.surfaceRaised },
                  pressed && styles.pressed,
                ]}
              >
                {loadingMore ? (
                  <ActivityIndicator color={colors.primaryStrong} />
                ) : (
                  <Text style={[styles.secondaryButtonText, { color: colors.primaryStrong }]}>
                    Load more
                  </Text>
                )}
              </Pressable>
            </View>
          ) : null
        }
        onRefresh={view === "saved" ? () => void handleRefresh() : undefined}
        refreshing={refreshing}
      />
      {jobs.emailing !== null && (
        <EmailApplicationModal
          key={jobs.emailing.job.jobId}
          job={jobs.emailing.job}
          applicantName={jobs.emailing.name}
          onClose={jobs.stopEmail}
        />
      )}
    </View>
  );
}

function JobResultCard({
  job,
  colors,
  isSaved,
  isSaving,
  onSave,
  formatDate,
  actions,
}: {
  job: JobSearchResult;
  colors: ReturnType<typeof import("@/lib/theme").useTheme>["theme"]["colors"];
  isSaved: boolean;
  isSaving: boolean;
  onSave: () => void;
  formatDate: (date: string | null) => string | null;
  actions: ReactNode;
}) {
  const posted = formatDate(job.posted_date);

  return (
    <View
      style={[styles.resultCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.resultHeader}>
        <View style={styles.resultTitleRow}>
          <Text style={[styles.resultTitle, { color: colors.textPrimary }]} numberOfLines={2}>
            {job.title}
          </Text>
          {job.match_score !== null && (
            <View style={[styles.matchBadge, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.matchBadgeText, { color: colors.primaryStrong }]}>
                {job.match_score}%
              </Text>
            </View>
          )}
        </View>
        {job.company !== null && (
          <Text style={[styles.resultCompany, { color: colors.textSecondary }]} numberOfLines={1}>
            {job.company}
          </Text>
        )}
        <View style={styles.resultMetaRow}>
          {job.location !== null && (
            <View style={styles.metaItem}>
              <Ionicons name="location-outline" size={13} color={colors.textDisabled} />
              <Text style={[styles.metaText, { color: colors.textSecondary }]} numberOfLines={1}>
                {job.location}
              </Text>
            </View>
          )}
          <View style={styles.metaItem}>
            <Ionicons name="globe-outline" size={13} color={colors.textDisabled} />
            <Text style={[styles.metaText, { color: colors.textSecondary }]} numberOfLines={1}>
              {job.source}
            </Text>
          </View>
          {posted !== null && (
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={13} color={colors.textDisabled} />
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>{posted}</Text>
            </View>
          )}
        </View>
      </View>

      {job.salary_range !== null && (
        <Text style={[styles.salaryText, { color: colors.textSecondary }]}>
          {t("jobSearch.salary", { range: job.salary_range })}
        </Text>
      )}

      {job.skills.length > 0 && (
        <View style={styles.skillRow}>
          {job.skills.slice(0, 6).map((skill) => (
            <View key={skill} style={[styles.skillTag, { backgroundColor: colors.primarySoft }]}>
              <Text
                style={[styles.skillTagText, { color: colors.primaryStrong }]}
                numberOfLines={1}
              >
                {skill}
              </Text>
            </View>
          ))}
          {job.skills.length > 6 && (
            <Text style={[styles.skillMore, { color: colors.textDisabled }]}>
              +{job.skills.length - 6}
            </Text>
          )}
        </View>
      )}

      {actions}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isSaved ? t("jobSearch.saved") : t("jobSearch.saveJob")}
        accessibilityState={{ busy: isSaving, disabled: isSaved || isSaving }}
        onPress={onSave}
        disabled={isSaved || isSaving}
        style={({ pressed }) => [
          styles.saveButton,
          {
            backgroundColor: isSaved ? colors.surfaceRaised : colors.primary,
          },
          pressed && !isSaved && styles.pressed,
          isSaved && styles.disabled,
        ]}
      >
        {isSaving ? (
          <ActivityIndicator color={colors.onPrimary} accessibilityLabel="Saving job" />
        ) : (
          <>
            <Ionicons
              name={isSaved ? "checkmark-circle" : "bookmark-outline"}
              size={16}
              color={isSaved ? colors.textDisabled : colors.onPrimary}
            />
            <Text
              style={[
                styles.saveButtonText,
                { color: isSaved ? colors.textDisabled : colors.onPrimary },
              ]}
            >
              {isSaved ? t("jobSearch.saved") : t("jobSearch.saveJob")}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 48,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  title: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 16,
  },
  viewRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  viewTab: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  viewTabText: {
    fontSize: 14,
    fontWeight: "700",
  },
  retryButton: {
    marginTop: 12,
    borderRadius: 12,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  searchRow: {
    marginBottom: 10,
  },
  searchInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
  },
  locationRow: {
    marginBottom: 12,
  },
  locationInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  primaryButton: {
    marginTop: 16,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
  },
  primaryButtonLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryButton: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 16,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.6,
  },
  notice: {
    marginTop: 16,
    borderRadius: 12,
    padding: 16,
  },
  noticeText: {
    fontSize: 14,
    lineHeight: 20,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  resultCard: {
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  resultHeader: {
    gap: 4,
  },
  resultTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  resultTitle: {
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
  },
  matchBadge: {
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  matchBadgeText: {
    fontSize: 13,
    fontWeight: "800",
  },
  resultCompany: {
    fontSize: 14,
    fontWeight: "500",
  },
  resultMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 4,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaText: {
    fontSize: 12,
    fontWeight: "500",
  },
  salaryText: {
    fontSize: 13,
    fontWeight: "600",
  },
  skillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  skillTag: {
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  skillTagText: {
    fontSize: 12,
    fontWeight: "600",
  },
  skillMore: {
    fontSize: 12,
    fontWeight: "600",
    alignSelf: "center",
  },
  saveButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 4,
  },
  saveButtonText: {
    fontSize: 14,
    fontWeight: "700",
  },
});
