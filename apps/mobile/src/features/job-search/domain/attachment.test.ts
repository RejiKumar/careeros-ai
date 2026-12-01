import { copyWithOriginalName, safeFileName } from "./attachment";

const mockCopy = jest.fn();
const mockCreate = jest.fn();

jest.mock("expo-file-system", () => {
  const join = (parts: (string | { uri: string })[]) =>
    parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
  return {
    Paths: { cache: "file:///cache" },
    Directory: class {
      uri: string;
      constructor(...parts: (string | { uri: string })[]) {
        this.uri = join(parts);
      }
      create(options: unknown) {
        mockCreate(options);
      }
    },
    File: class {
      uri: string;
      constructor(...parts: (string | { uri: string })[]) {
        this.uri = join(parts);
      }
      async copy(destination: { uri: string }, options: unknown) {
        mockCopy(this.uri, destination.uri, options);
      }
    },
  };
});

describe("attachment", () => {
  it("keeps the user's file name", () => {
    expect(safeFileName("Ada Lovelace - CV (2026).pdf")).toBe("Ada Lovelace - CV (2026).pdf");
  });

  it("removes characters that could escape the folder", () => {
    expect(safeFileName("../../secret.pdf")).toBe("_.._secret.pdf");
    expect(safeFileName("a\\b:c.pdf")).toBe("a_b_c.pdf");
    expect(safeFileName("  ")).toBe("resume");
  });

  it("copies the picked file under its original name", async () => {
    const uri = await copyWithOriginalName("file:///cache/picker/8ef64a8e.pdf", "My CV.pdf");

    expect(uri).toBe("file:///cache/email-attachment/My CV.pdf");
    expect(mockCreate).toHaveBeenCalledWith({ intermediates: true, idempotent: true });
    expect(mockCopy).toHaveBeenCalledWith(
      "file:///cache/picker/8ef64a8e.pdf",
      "file:///cache/email-attachment/My CV.pdf",
      { overwrite: true },
    );
  });
});
