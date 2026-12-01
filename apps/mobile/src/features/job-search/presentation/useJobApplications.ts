import { useCallback, useRef, useState } from "react";
import { Linking } from "react-native";

import { ApiClient } from "@/services/api";
import { ApiError, type SavedJobResponse } from "@/services/contract";

import { t } from "../../../i18n";
import { isWebUrl, type ApplyTarget } from "../domain/apply";
import { loadJobContacts, rememberJobContacts, type JobContacts } from "../domain/contactStore";

export type SavedState =
  { status: "loading" } | { status: "error" } | { status: "success"; items: SavedJobResponse[] };

interface Options {
  apiClient: ApiClient;
  accessToken: string | undefined;
  guestId: string | undefined;
  onUnauthorized: () => void;
}

// Saved jobs, applying and emailing for the job search screen.
export function useJobApplications({ apiClient, accessToken, guestId, onUnauthorized }: Options) {
  const [saved, setSaved] = useState<SavedState>({ status: "loading" });
  const [contacts, setContacts] = useState<JobContacts>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [emailing, setEmailing] = useState<{ job: ApplyTarget; name: string | null } | null>(null);
  const [preparingId, setPreparingId] = useState<string | null>(null);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [removingId, setRemovingId] = useState<string | null>(null);
  const saving = useRef(new Set<string>());
  const preparing = useRef(false);

  const fail = useCallback(
    (err: unknown, message: string) => {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
      } else {
        setActionError(message);
      }
    },
    [onUnauthorized],
  );

  const load = useCallback(async () => {
    if (accessToken === undefined && guestId === undefined) {
      onUnauthorized();
      return;
    }
    setContacts(await loadJobContacts());
    try {
      const items = await apiClient.listSavedJobs(accessToken, guestId);
      setSaved({ status: "success", items });
    } catch (err) {
      setSaved({ status: "error" });
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
      }
    }
  }, [apiClient, accessToken, guestId, onUnauthorized]);

  async function save(job: ApplyTarget) {
    if (saving.current.has(job.jobId)) {
      return;
    }
    saving.current.add(job.jobId);
    setSavingIds(new Set(saving.current));
    try {
      const row = await apiClient.saveJob(
        accessToken,
        {
          job_id: job.jobId,
          title: job.title,
          company: job.company,
          source: job.source,
          url: job.url,
        },
        guestId,
      );
      await rememberJobContacts(job.jobId, job.contactEmails);
      if (job.contactEmails.length > 0) {
        setContacts((prev) => ({ ...prev, [job.jobId]: job.contactEmails }));
      }
      setSaved((prev) => ({
        status: "success",
        items: [row, ...(prev.status === "success" ? prev.items : [])],
      }));
      setActionError(null);
    } catch (err) {
      fail(err, t("jobSearch.saveError"));
    } finally {
      saving.current.delete(job.jobId);
      setSavingIds(new Set(saving.current));
    }
  }

  async function remove(jobId: string) {
    setRemovingId(jobId);
    try {
      await apiClient.deleteSavedJob(accessToken, jobId, guestId);
      setSaved((prev) =>
        prev.status === "success"
          ? { status: "success", items: prev.items.filter((item) => item.job_id !== jobId) }
          : prev,
      );
      setActionError(null);
    } catch (err) {
      fail(err, t("apply.removeError"));
    } finally {
      setRemovingId(null);
    }
  }

  async function apply(job: ApplyTarget) {
    if (!isWebUrl(job.url)) {
      setActionError(t("apply.noLink"));
      return;
    }
    try {
      await Linking.openURL(job.url);
      setActionError(null);
    } catch {
      setActionError(t("apply.openError"));
    }
  }

  // The applicant's name signs the draft; without a resume the user types it.
  async function startEmail(job: ApplyTarget) {
    if (preparing.current) {
      return;
    }
    preparing.current = true;
    setPreparingId(job.jobId);
    setActionError(null);
    let name: string | null = null;
    try {
      const [resume] = await apiClient.listResumes(accessToken, guestId);
      if (resume !== undefined) {
        const detail = await apiClient.getResume(accessToken, resume.id, guestId);
        name = detail.parsed?.contact.full_name ?? null;
      }
    } catch {
      // The draft is still usable without a name.
    }
    preparing.current = false;
    setPreparingId(null);
    setEmailing({ job, name });
  }

  return {
    saved,
    contacts,
    savingIds,
    removingId,
    actionError,
    emailing,
    preparingId,
    load,
    save,
    remove,
    apply,
    startEmail,
    stopEmail: () => setEmailing(null),
  };
}
