import { render } from "@testing-library/react-native";
import { useEffect } from "react";

import { useScrollTop } from "./useScrollTop";

jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void) => {
    const React = jest.requireActual("react");
    React.useEffect(callback, [callback]);
  },
}));

interface FakeList {
  scrollTo?: jest.Mock;
  scrollToOffset?: jest.Mock;
}

function Screen({ node }: { node: FakeList }) {
  const ref = useScrollTop<FakeList>();
  useEffect(() => {
    ref.current = node;
  });
  return null;
}

describe("useScrollTop", () => {
  it("returns a scroll view to the top when the screen is left", async () => {
    const node = { scrollTo: jest.fn() };
    const view = await render(<Screen node={node} />);
    node.scrollTo.mockClear();

    await view.unmount();

    expect(node.scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  });

  it("returns a list to the top", async () => {
    const node = { scrollToOffset: jest.fn() };
    const view = await render(<Screen node={node} />);

    await view.unmount();

    expect(node.scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: false });
  });
});
