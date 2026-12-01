import { fireEvent, render, userEvent } from "@testing-library/react-native";

import { ThemeProvider } from "@/lib/theme";
import { ApiError, type AtsCheckResponse } from "@/services/contract";

import AtsScreen from "./AtsScreen";

const mockListResumes = jest.fn();
const mockCheckAts = jest.fn();
const mockCheckKeywords = jest.fn();
const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useFocusEffect: (callback: () => void) => {
    const React = jest.requireActual("react");
    React.useEffect(callback, [callback]);
  },
}));

jest.mock("@/lib/auth", () => {
  const auth = {
    status: "signedIn",
    session: { access_token: "test-token" },
    guestId: null,
    handleUnauthorized: jest.fn(),
  };
  return { useAuth: () => auth };
});

jest.mock("@/services/api", () => ({
  ApiClient: jest.fn().mockImplementation(() => ({
    listResumes: (...args: unknown[]) => mockListResumes(...args),
    checkAts: (...args: unknown[]) => mockCheckAts(...args),
    checkAtsKeywords: (...args: unknown[]) => mockCheckKeywords(...args),
  })),
}));

const report: AtsCheckResponse = {
  resume_id: "r1",
  resume_version_id: "v1",
  score: 72,
  checks: [
    {
      id: "skills",
      label: "Skills section",
      status: "warn",
      detail: "Only 2 listed.",
      points: 7,
      max_points: 15,
    },
  ],
};

function renderScreen() {
  return render(
    <ThemeProvider>
      <AtsScreen />
    </ThemeProvider>,
  );
}

describe("AtsScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockListResumes.mockResolvedValue([{ id: "r1", title: "My Resume" }]);
    mockCheckAts.mockResolvedValue(report);
  });

  it("checks the first resume as soon as it opens", async () => {
    const view = await renderScreen();

    expect(await view.findByText("72")).toBeTruthy();
    expect(view.getByLabelText("Skills section: Improve. Only 2 listed.")).toBeTruthy();
    expect(view.getByText(/not an official ATS score/)).toBeTruthy();
    expect(mockCheckAts).toHaveBeenCalledWith("test-token", "r1", undefined);
    expect(mockCheckKeywords).not.toHaveBeenCalled();
  });

  it("shows matched and missing keywords for a job description", async () => {
    mockCheckKeywords.mockResolvedValue({
      resume_id: "r1",
      resume_version_id: "v1",
      coverage: 50,
      matched: ["Python"],
      missing: ["Kubernetes"],
    });
    const view = await renderScreen();

    await fireEvent.changeText(
      await view.findByLabelText("Job description"),
      "Backend role needing Python and Kubernetes.",
    );
    await userEvent.press(view.getByLabelText("Check keywords"));

    expect(await view.findByText("50% of keywords found")).toBeTruthy();
    expect(view.getByText("Python")).toBeTruthy();
    expect(view.getByText("Kubernetes")).toBeTruthy();
  });

  it("shows the daily limit message from the API", async () => {
    mockCheckKeywords.mockRejectedValue(
      new ApiError(429, "You've used your 3 free AI actions for today.", "daily_ai_limit_reached"),
    );
    const view = await renderScreen();

    await fireEvent.changeText(
      await view.findByLabelText("Job description"),
      "Backend role needing Python and Kubernetes.",
    );
    await userEvent.press(view.getByLabelText("Check keywords"));

    expect(await view.findByText(/3 free AI actions/)).toBeTruthy();
  });

  it("does not check text that is too short to be a job description", async () => {
    const view = await renderScreen();

    await fireEvent.changeText(await view.findByLabelText("Job description"), "js");
    await userEvent.press(view.getByLabelText("Check keywords"));

    expect(view.getByText(/Paste at least 30 characters/)).toBeTruthy();
    expect(mockCheckKeywords).not.toHaveBeenCalled();
  });

  it("asks for a resume when there is none", async () => {
    mockListResumes.mockResolvedValue([]);
    const view = await renderScreen();

    await userEvent.press(await view.findByLabelText("Import a resume"));

    expect(mockPush).toHaveBeenCalledWith("/resume");
    expect(mockCheckAts).not.toHaveBeenCalled();
  });

  it("retries after a failed check", async () => {
    mockCheckAts.mockRejectedValueOnce(new Error("offline"));
    const view = await renderScreen();

    await userEvent.press(await view.findByLabelText("Try again"));

    expect(await view.findByText("72")).toBeTruthy();
  });
});
