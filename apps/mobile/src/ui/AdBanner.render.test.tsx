import { act, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

const mockBannerProps: { onAdLoaded?: () => void } = {};

jest.mock("react-native-google-mobile-ads", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: () => ({
      initialize: jest.fn().mockResolvedValue(undefined),
      setRequestConfiguration: jest.fn().mockResolvedValue(undefined),
    }),
    AdsConsent: { gatherConsent: jest.fn().mockResolvedValue({ canRequestAds: true }) },
    MaxAdContentRating: { PG: "PG" },
    TestIds: { BANNER: "test" },
    BannerAdSize: { ANCHORED_ADAPTIVE_BANNER: "ANCHORED_ADAPTIVE_BANNER" },
    useForeground: jest.fn(),
    BannerAd: (props: { onAdLoaded: () => void }) => {
      mockBannerProps.onAdLoaded = props.onAdLoaded;
      return <View testID="banner" />;
    },
  };
});

describe("AdBanner slot", () => {
  it("takes the pinned-slot spacing only once an ad is showing", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const AdBanner = require("./AdBanner").default;
    const view = await render(<AdBanner loadedStyle={{ paddingVertical: 8 }} />);
    const slotStyle = () => StyleSheet.flatten(view.getByTestId("banner").parent?.props.style);

    expect(slotStyle()?.paddingVertical).toBeUndefined();

    await act(async () => mockBannerProps.onAdLoaded?.());

    expect(slotStyle()?.paddingVertical).toBe(8);
  });
});
