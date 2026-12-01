import type { JobSearchResult } from "@/services/contract";

import { appendNewResults } from "./results";

const job = (id: string, title: string): JobSearchResult => ({
  id,
  title,
  company: "Acme",
  location: "Kochi",
  source: "LinkedIn",
  url: "https://example.org",
  description: "",
  skills: [],
  match_score: null,
  salary_range: null,
  posted_date: null,
});

describe("appendNewResults", () => {
  it("adds only postings that are not already listed", () => {
    const merged = appendNewResults(
      [job("1", "Developer")],
      [job("1", "Developer"), job("9", "developer"), job("2", "Tester"), job("3", "Tester")],
    );

    expect(merged.map((item) => item.id)).toEqual(["1", "2"]);
  });
});
