// Applying to a job: link safety, email validation and the editable draft.

export interface ApplyTarget {
  jobId: string;
  title: string;
  company: string;
  source: string;
  url: string;
  /** Addresses written in the posting. Never guessed. */
  contactEmails: string[];
}

export interface EmailDraft {
  subject: string;
  body: string;
}

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;

// Job links come from external boards, so only ordinary web links are opened.
export function isWebUrl(url: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(url.trim());
}

export function parseRecipients(input: string): string[] {
  return input
    .split(/[,;\s]+/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

export function areValidRecipients(recipients: string[]): boolean {
  return recipients.length > 0 && recipients.every((email) => EMAIL_RE.test(email));
}

// A starting point the user edits. It states only the job and the user's own name.
export function buildApplicationDraft(job: ApplyTarget, applicantName: string | null): EmailDraft {
  const name = applicantName?.trim() ?? "";
  const atCompany = job.company.trim() !== "" ? ` at ${job.company.trim()}` : "";
  return {
    subject: `Application for ${job.title}${name !== "" ? ` - ${name}` : ""}`,
    body: [
      "Dear Hiring Team,",
      "",
      `I would like to apply for the ${job.title} position${atCompany}. Please find my resume attached.`,
      "",
      "Thank you for your time. I look forward to hearing from you.",
      "",
      "Regards,",
      name,
    ].join("\n"),
  };
}
