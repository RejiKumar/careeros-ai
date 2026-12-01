import AsyncStorage from "@react-native-async-storage/async-storage";

// Remembers, on this device, the addresses a posting listed so that "Email HR"
// still has them after the job is saved. They are public posting data; losing
// them is harmless, so every storage failure is ignored.

const KEY = "careeros.jobs.contacts.v1";
const MAX_JOBS = 200;

export type JobContacts = Record<string, string[]>;

export async function loadJobContacts(): Promise<JobContacts> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed: unknown = raw === null ? null : JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string[]] =>
          Array.isArray(entry[1]) && entry[1].every((value) => typeof value === "string"),
      ),
    );
  } catch {
    return {};
  }
}

export async function rememberJobContacts(jobId: string, emails: string[]): Promise<void> {
  if (emails.length === 0) {
    return;
  }
  try {
    const current = await loadJobContacts();
    delete current[jobId];
    const entries = [...Object.entries(current), [jobId, emails] as const].slice(-MAX_JOBS);
    await AsyncStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // The user can still type the address.
  }
}
