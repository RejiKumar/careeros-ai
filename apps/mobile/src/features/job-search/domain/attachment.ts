import { Directory, File, Paths } from "expo-file-system";

// Characters that cannot appear in a file name, plus control characters.
const UNSAFE_NAME_CHARS = /[\\/:*?"<>|\u0000-\u001f]/g;

export function safeFileName(name: string): string {
  const cleaned = name.replace(UNSAFE_NAME_CHARS, "_").trim();
  return cleaned.replace(/^\.+/, "") || "resume";
}

// The file picker caches a copy under a random name. Employers should receive
// the file under the user's own name, so copy it to the cache with that name.
export async function copyWithOriginalName(uri: string, name: string): Promise<string> {
  const folder = new Directory(Paths.cache, "email-attachment");
  folder.create({ intermediates: true, idempotent: true });
  const copy = new File(folder, safeFileName(name));
  await new File(uri).copy(copy, { overwrite: true });
  return copy.uri;
}
