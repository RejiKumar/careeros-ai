import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";

interface Scrollable {
  scrollTo?: (options: { y: number; animated: boolean }) => void;
  scrollToOffset?: (params: { offset: number; animated: boolean }) => void;
}

/**
 * Ref for a screen's main ScrollView or FlatList. Tab screens stay mounted, so
 * without this they reopen wherever the user last scrolled.
 */
export function useScrollTop<T>() {
  const ref = useRef<T>(null);
  useFocusEffect(
    useCallback(() => {
      const toTop = () => {
        const node = ref.current as Scrollable | null;
        node?.scrollTo?.({ y: 0, animated: false });
        node?.scrollToOffset?.({ offset: 0, animated: false });
      };
      toTop();
      // Also on leaving, so the screen is already at the top when it reappears.
      return toTop;
    }, []),
  );
  return ref;
}
