import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode, Ref } from "react";
import { Tab } from "@bosch/react-frok";
import ScrollableTabNavigation from "./ScrollableTabNavigation";

vi.mock("@bosch/react-frok", () => ({
  Button: ({
    "aria-label": ariaLabel,
    disabled,
    onClick,
    className,
  }: {
    "aria-label"?: string;
    disabled?: boolean;
    onClick?: () => void;
    className?: string;
  }) => (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={className}
    />
  ),
  Tab: ({ children }: { children: ReactNode }) => (
    <li role="none">
      <button type="button" role="tab">
        {children}
      </button>
    </li>
  ),
  TabNavigation: ({
    children,
    className,
    tablist,
  }: {
    children: ReactNode;
    className?: string;
    tablist?: { ref?: Ref<HTMLOListElement> };
  }) => (
    <div className={className}>
      <ol ref={tablist?.ref} data-testid="tab-navigation" className="a-tab-navigation">
        {children}
      </ol>
    </div>
  ),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("ScrollableTabNavigation", () => {
  it("shows arrows for overflowing tabs and scrolls the tab strip", () => {
    render(
      <ScrollableTabNavigation>
        <Tab value="first">First tab</Tab>
        <Tab value="second">Second tab</Tab>
      </ScrollableTabNavigation>,
    );

    const navigation = screen.getByTestId("tab-navigation");
    Object.defineProperties(navigation, {
      scrollWidth: { configurable: true, value: 500 },
      clientWidth: { configurable: true, value: 250 },
    });
    fireEvent(window, new Event("resize"));

    const leftArrow = screen.getByRole("button", { name: /scroll.*left/i });
    const rightArrow = screen.getByRole("button", { name: /scroll.*right/i });
    expect(leftArrow).toHaveClass("a-page-indicator__caret", "-left", "-end");
    expect(rightArrow).toHaveClass("a-page-indicator__caret", "-right");
    expect(leftArrow).toBeDisabled();
    expect(rightArrow).toBeEnabled();

    fireEvent.click(rightArrow);

    expect(navigation.scrollLeft).toBe(200);
    expect(leftArrow).toBeEnabled();
    expect(rightArrow).toBeEnabled();

    navigation.scrollLeft = 250;
    fireEvent.scroll(navigation);

    expect(rightArrow).toBeDisabled();
  });
});
