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

// Saved jobs, applying, emailing and tracking for the job search screen.
export function useJobApplications({ apiClient, accessToken, guestId, onUnauthorized }: Options) {
  const [saved, setSaved] = useState<SavedState>({ status: "loading" });
  const [contacts, setContacts] = useState<JobContacts>({});
  const [trackedIds, setTrackedIds] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const [emailing, setEmailing] = useState<{ job: ApplyTarget; name: string | null } | null>(null);
  const [preparingId, setPreparingId] = useState<string | null>(null);
  const trackingIds = useRef(new Set<string>());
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
    try {
      const applications = await apiClient.listApplications(accessToken, undefined, guestId);
      setTrackedIds(new Set(applications.flatMap((a) => (a.job_id ? [a.job_id] : []))));
    } catch {
      // Tracker state only changes a button label; the tracker screen reports errors.
    }
  }, [apiClient, accessToken, guestId, onUnauthorized]);

  async function save(job: ApplyTarget) {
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
    }
  }

  async function remove(jobId: string) {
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

  // Only ever called from an explicit tap: opening a link or mail app is not
  // proof that the user applied.
  async function track(job: ApplyTarget) {
    if (trackedIds.has(job.jobId) || trackingIds.current.has(job.jobId)) {
      return;
    }
    trackingIds.current.add(job.jobId);
    try {
      await apiClient.createApplication(
        accessToken,
        {
          job_id: job.jobId,
          job_title: job.title,
          company: job.company,
          url: job.url,
          status: "applied",
        },
        guestId,
      );
      setTrackedIds((prev) => new Set([...prev, job.jobId]));
      setActionError(null);
    } catch (err) {
      fail(err, t("apply.trackError"));
    } finally {
      trackingIds.current.delete(job.jobId);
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
    trackedIds,
    actionError,
    emailing,
    preparingId,
    load,
    save,
    remove,
    apply,
    track,
    startEmail,
    stopEmail: () => setEmailing(null),
  };
}
