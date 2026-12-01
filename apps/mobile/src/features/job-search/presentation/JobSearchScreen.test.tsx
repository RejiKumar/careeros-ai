import { fireEvent, render, userEvent, waitFor } from "@testing-library/react-native";
import { Keyboard, Linking } from "react-native";

import { ThemeProvider } from "@/lib/theme";
import type { JobSearchResult, SavedJobResponse } from "@/services/contract";

import JobSearchScreen from "./JobSearchScreen";

const mockSearchJobs = jest.fn();
const mockListSavedJobs = jest.fn();
const mockSaveJob = jest.fn();
const mockDeleteSavedJob = jest.fn();
const mockListResumes = jest.fn();
const mockGetResume = jest.fn();
const mockCompose = jest.fn();
const mockMailAvailable = jest.fn();
const mockHandleUnauthorized = jest.fn();

jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void) => {
    const React = jest.requireActual("react");
    React.useEffect(callback, [callback]);
  },
}));

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("expo-mail-composer", () => ({
  isAvailableAsync: () => mockMailAvailable(),
  composeAsync: (...args: unknown[]) => mockCompose(...args),
}));

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));

jest.mock("@/lib/auth", () => {
  const auth = {
    status: "signedIn",
    session: { access_token: "test-token" },
    guestId: null,
    handleUnauthorized: () => mockHandleUnauthorized(),
  };
  return { useAuth: () => auth };
});

jest.mock("@/services/api", () => ({
  ApiClient: jest.fn().mockImplementation(() => ({
    searchJobs: (...args: unknown[]) => mockSearchJobs(...args),
    listSavedJobs: (...args: unknown[]) => mockListSavedJobs(...args),
    saveJob: (...args: unknown[]) => mockSaveJob(...args),
    deleteSavedJob: (...args: unknown[]) => mockDeleteSavedJob(...args),
    listResumes: (...args: unknown[]) => mockListResumes(...args),
    getResume: (...args: unknown[]) => mockGetResume(...args),
  })),
}));

const result: JobSearchResult = {
  id: "j1",
  title: "React Developer",
  company: "Acme",
  location: "Kochi",
  source: "LinkedIn",
  url: "https://example.org/j1",
  description: "Build apps.",
  skills: [],
  match_score: null,
  salary_range: null,
  posted_date: null,
  contact_emails: ["careers@acme.in"],
};

const savedJob: SavedJobResponse = {
  id: "s1",
  job_id: "j2",
  job_title: "Data Analyst",
  company: "Globex",
  source: "Indeed",
  url: "https://example.org/j2",
  saved_at: "2026-12-01T00:00:00Z",
};

function renderScreen() {
  return render(
    <ThemeProvider>
      <JobSearchScreen />
    </ThemeProvider>,
  );
}

async function search(view: Awaited<ReturnType<typeof renderScreen>>) {
  await fireEvent.changeText(view.getByLabelText("Search by title, skill, or keyword..."), "react");
  await userEvent.press(view.getByLabelText("Search jobs"));
  await view.findByText("React Developer");
}

describe("JobSearchScreen apply flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchJobs.mockResolvedValue({ results: [result], has_more: false });
    mockListSavedJobs.mockResolvedValue([]);
    mockListResumes.mockResolvedValue([{ id: "r1" }]);
    mockGetResume.mockResolvedValue({ parsed: { contact: { full_name: "Ada Lovelace" } } });
    mockMailAvailable.mockResolvedValue(true);
    mockCompose.mockResolvedValue({ status: "sent" });
  });

  it("opens the posting without marking the job as applied", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    const view = await renderScreen();
    await search(view);

    await userEvent.press(view.getByLabelText("Apply for React Developer"));

    expect(open).toHaveBeenCalledWith("https://example.org/j1");
    expect(view.queryByText(/I applied/)).toBeNull();
  });

  it("hands a reviewable draft to the mail app", async () => {
    const view = await renderScreen();
    await search(view);

    await userEvent.press(view.getByLabelText("Email the employer about React Developer"));
    expect(await view.findByDisplayValue("careers@acme.in")).toBeTruthy();
    expect(view.getByDisplayValue("Application for React Developer - Ada Lovelace")).toBeTruthy();
    expect(mockCompose).not.toHaveBeenCalled();

    await userEvent.press(view.getByLabelText("Review in email app"));

    await waitFor(() => expect(mockCompose).toHaveBeenCalledTimes(1));
    expect(mockCompose.mock.calls[0]?.[0]).toMatchObject({
      recipients: ["careers@acme.in"],
      attachments: [],
    });
  });

  it("refuses an invalid address", async () => {
    const view = await renderScreen();
    await search(view);
    await userEvent.press(view.getByLabelText("Email the employer about React Developer"));

    await fireEvent.changeText(await view.findByLabelText("To"), "not-an-email");
    await userEvent.press(view.getByLabelText("Review in email app"));

    expect(await view.findByText("Enter a valid email address.")).toBeTruthy();
    expect(mockCompose).not.toHaveBeenCalled();
  });

  it("says so when the device has no email app", async () => {
    mockMailAvailable.mockResolvedValue(false);
    const view = await renderScreen();
    await search(view);
    await userEvent.press(view.getByLabelText("Email the employer about React Developer"));

    await userEvent.press(await view.findByLabelText("Review in email app"));

    expect(await view.findByText("No email app was found on this device.")).toBeTruthy();
  });

  it("lists saved jobs and removes one", async () => {
    mockListSavedJobs.mockResolvedValue([savedJob]);
    mockDeleteSavedJob.mockResolvedValue(undefined);
    const view = await renderScreen();

    await userEvent.press(await view.findByLabelText("Saved (1)"));
    expect(await view.findByText("Data Analyst")).toBeTruthy();

    await userEvent.press(view.getByLabelText("Remove Data Analyst from saved jobs"));
    expect(await view.findByText(/No saved jobs yet/)).toBeTruthy();
    expect(mockDeleteSavedJob).toHaveBeenCalledWith("test-token", "j2", undefined);
  });

  it("shows only the search button's loader while searching", async () => {
    mockSearchJobs.mockReturnValue(new Promise(() => {}));
    const view = await renderScreen();

    await fireEvent.changeText(
      view.getByLabelText("Search by title, skill, or keyword..."),
      "react",
    );
    await userEvent.press(view.getByLabelText("Search jobs"));

    expect(view.getByLabelText("Searching")).toBeTruthy();
    expect(view.queryByLabelText("Loading search results")).toBeNull();
  });

  it("shows a loader in the Save button until the job is saved", async () => {
    mockSaveJob.mockReturnValue(new Promise(() => {}));
    const view = await renderScreen();
    await search(view);

    await userEvent.press(view.getByLabelText("Save"));

    expect(await view.findByLabelText("Saving job")).toBeTruthy();
    await userEvent.press(view.getByLabelText("Save"));
    expect(mockSaveJob).toHaveBeenCalledTimes(1);
  });

  it("shows no saved count until the list has loaded", async () => {
    mockListSavedJobs.mockReturnValue(new Promise(() => {}));
    const view = await renderScreen();

    expect(view.getByLabelText("Saved")).toBeTruthy();
    expect(view.queryByText("Saved (0)")).toBeNull();
  });

  it("closes the keyboard when a search starts", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    const view = await renderScreen();

    await search(view);

    expect(dismiss).toHaveBeenCalled();
  });

  it("loads the next page with the cursor and the original search", async () => {
    mockSearchJobs.mockResolvedValueOnce({ results: [result], next_cursor: "p:abc" });
    mockSearchJobs.mockResolvedValueOnce({
      results: [
        { ...result, id: "again" },
        { ...result, id: "j9", title: "Vue Developer" },
      ],
      next_cursor: null,
    });
    const view = await renderScreen();
    await search(view);
    await fireEvent.changeText(
      view.getByLabelText("Search by title, skill, or keyword..."),
      "something else",
    );

    await userEvent.press(view.getByLabelText("Load more results"));

    expect(await view.findByText("Vue Developer")).toBeTruthy();
    expect(view.getAllByText("React Developer")).toHaveLength(1);
    const call = mockSearchJobs.mock.calls[1];
    expect(call?.[1]).toBe("react");
    expect(call?.[7]).toBe("p:abc");
    expect(view.queryByLabelText("Load more results")).toBeNull();
  });

  it("offers no further page when the API gives no cursor", async () => {
    const view = await renderScreen();
    await search(view);

    expect(view.queryByLabelText("Load more results")).toBeNull();
  });

  it("offers a retry when saved jobs cannot be loaded", async () => {
    mockListSavedJobs.mockRejectedValueOnce(new Error("offline"));
    const view = await renderScreen();

    await userEvent.press(view.getByLabelText("Saved"));
    mockListSavedJobs.mockResolvedValue([savedJob]);
    await userEvent.press(await view.findByLabelText("Try again"));

    expect(await view.findByText("Data Analyst")).toBeTruthy();
  });
});
