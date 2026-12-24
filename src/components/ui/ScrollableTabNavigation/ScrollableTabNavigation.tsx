import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
} from "react";
import { Button, TabNavigation } from "@bosch/react-frok";
import "./ScrollableTabNavigation.scss";

interface ScrollableTabNavigationProps
  extends Omit<
    ComponentProps<typeof TabNavigation>,
    "children" | "className" | "onTabSelect" | "tablist"
  > {
  children: ComponentProps<typeof TabNavigation>["children"];
  className?: string;
  onTabSelect?: (event: MouseEvent<HTMLElement>, data: { value: unknown }) => void;
}

function ScrollableTabNavigation({
  children,
  className,
  ...tabNavigationProps
}: Readonly<ScrollableTabNavigationProps>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const navigationRef = useRef<HTMLOListElement>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const navigation = navigationRef.current;
    if (!navigation) return;

    const maxScroll = navigation.scrollWidth - navigation.clientWidth;
    setHasOverflow(maxScroll > 1);
    setCanScrollLeft(navigation.scrollLeft > 1);
    setCanScrollRight(maxScroll - navigation.scrollLeft > 1);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const navigation = navigationRef.current;
    if (!container || !navigation) return;

    updateScrollState();
    navigation.addEventListener("scroll", updateScrollState);
    globalThis.addEventListener("resize", updateScrollState);

    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateScrollState);
    resizeObserver?.observe(container);
    resizeObserver?.observe(navigation);

    const mutationObserver = new MutationObserver(updateScrollState);
    mutationObserver.observe(navigation, { childList: true, subtree: true });

    return () => {
      navigation.removeEventListener("scroll", updateScrollState);
      globalThis.removeEventListener("resize", updateScrollState);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
    };
  }, [children, updateScrollState]);

  const scroll = (direction: -1 | 1) => {
    const navigation = navigationRef.current;
    if (!navigation) return;

    navigation.scrollLeft += direction * Math.max(navigation.clientWidth * 0.8, 120);
    updateScrollState();
  };

  return (
    <div ref={containerRef} className={`scrollable-tab-navigation ${className || ""}`}>
      {hasOverflow && (
        <Button
          className={`a-page-indicator__caret -left scrollable-tab-navigation__arrow${canScrollLeft ? "" : " -end"}`}
          mode="integrated"
          aria-label="scroll-Tabs-Left"
          disabled={!canScrollLeft}
          onClick={() => scroll(-1)}
        />
      )}
      <TabNavigation
        {...tabNavigationProps}
        className="scrollable-tab-navigation__tabs"
        tablist={{ ref: navigationRef }}
      >
        {children}
      </TabNavigation>
      {hasOverflow && (
        <Button
          className={`a-page-indicator__caret -right scrollable-tab-navigation__arrow${canScrollRight ? "" : " -end"}`}
          mode="integrated"
          aria-label="scroll-Tabs-Right"
          disabled={!canScrollRight}
          onClick={() => scroll(1)}
        />
      )}
    </div>
  );
}

export default ScrollableTabNavigation;
