import {
  areValidRecipients,
  buildApplicationDraft,
  isWebUrl,
  parseRecipients,
  type ApplyTarget,
} from "./apply";

const job: ApplyTarget = {
  jobId: "j1",
  title: "React Developer",
  company: "Acme",
  source: "LinkedIn",
  url: "https://example.org/j1",
  contactEmails: [],
};

describe("apply", () => {
  it("opens only ordinary web links", () => {
    expect(isWebUrl("https://example.org/job")).toBe(true);
    expect(isWebUrl("")).toBe(false);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl("intent://scan/#Intent;end")).toBe(false);
    expect(isWebUrl("file:///etc/passwd")).toBe(false);
  });

  it("validates every recipient", () => {
    expect(areValidRecipients(parseRecipients("hr@acme.in, jobs@acme.in"))).toBe(true);
    expect(areValidRecipients(parseRecipients("hr@acme.in, nope"))).toBe(false);
    expect(areValidRecipients(parseRecipients("   "))).toBe(false);
  });

  it("drafts with only the job details and the applicant's name", () => {
    const draft = buildApplicationDraft(job, "Ada Lovelace");

    expect(draft.subject).toBe("Application for React Developer - Ada Lovelace");
    expect(draft.body).toContain("the React Developer position at Acme.");
    expect(draft.body.endsWith("Regards,\nAda Lovelace")).toBe(true);
  });

  it("leaves out a missing company or name instead of inventing one", () => {
    const draft = buildApplicationDraft({ ...job, company: "" }, null);

    expect(draft.subject).toBe("Application for React Developer");
    expect(draft.body).toContain("the React Developer position. ");
    expect(draft.body.endsWith("Regards,\n")).toBe(true);
  });
});
