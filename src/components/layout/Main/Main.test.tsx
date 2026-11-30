import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";

vi.mock("../../../routes/Routes", () => ({
  default: () => React.createElement("div", { "data-testid": "app-routes" }, "Routes"),
}));

vi.mock("../Breadcrumbs/Breadcrumbs", () => ({
  default: () => React.createElement("div", { "data-testid": "breadcrumbs" }, "Breadcrumbs"),
}));

vi.mock("../../ui/MessagesList/MessagesList", () => ({
  default: () => React.createElement("div", { "data-testid": "messages-list" }, "Messages"),
}));

import Main from "./Main";

describe("Main", () => {
  it("renders main element", () => {
    render(React.createElement(Main));
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it.each<{ name: string; testId: string }>([
    { name: "breadcrumbs", testId: "breadcrumbs" },
    { name: "messages list", testId: "messages-list" },
    { name: "app routes", testId: "app-routes" },
  ])("renders $name", ({ testId }) => {
    render(React.createElement(Main));
    expect(screen.getByTestId(testId)).toBeInTheDocument();
  });
});
