import type { JobSearchResult } from "@/services/contract";

// Job boards repeat a posting under new ids, so the id alone cannot spot it.
function postingKey(job: JobSearchResult): string {
  return [job.title, job.company ?? "", job.location ?? ""].join("|").toLowerCase();
}

/** The list with those postings from the next page that are not already in it. */
export function appendNewResults(
  shown: JobSearchResult[],
  next: JobSearchResult[],
): JobSearchResult[] {
  const ids = new Set(shown.map((job) => job.id));
  const keys = new Set(shown.map(postingKey));
  const added = next.filter((job) => {
    if (ids.has(job.id) || keys.has(postingKey(job))) {
      return false;
    }
    ids.add(job.id);
    keys.add(postingKey(job));
    return true;
  });
  return [...shown, ...added];
}
