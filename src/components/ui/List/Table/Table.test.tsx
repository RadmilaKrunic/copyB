import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@bosch/react-frok", () => ({
  Table: ({ children, className }: { children: React.ReactNode; className?: string }) =>
    React.createElement("table", { className }, children),
  TableHead: ({ children }: { children: React.ReactNode }) =>
    React.createElement("thead", null, children),
  TableBody: ({ children }: { children: React.ReactNode }) =>
    React.createElement("tbody", null, children),
  TableRow: ({
    children,
    onClick,
    onKeyDown,
    tabIndex,
    className,
  }: {
    children: React.ReactNode;
    onKeyDown?: (e: React.KeyboardEvent) => void;
    tabIndex?: number;
    className?: string;
    onClick?: (event: React.MouseEvent) => void;
  }) => React.createElement("tr", { onClick, onKeyDown, tabIndex, className }, children),
  TableCell: ({
    children,
    header,
    colSpan,
    "data-testid": dtid,
    onClick,
  }: {
    children?: React.ReactNode;
    header?: boolean;
    colSpan?: number;
    "data-testid"?: string;
    onClick?: () => void;
  }) =>
    React.createElement(header ? "th" : "td", { colSpan, "data-testid": dtid, onClick }, children),
  Checkbox: ({
    id,
    onChange,
  }: {
    id: string;
    label?: string;
    checked?: boolean;
    onChange?: () => void;
    disabled?: boolean;
    onClick?: (e: React.MouseEvent) => void;
  }) => React.createElement("button", { id, "data-testid": id, onClick: () => onChange?.() }),
}));

import Table from "./Table";

interface TestRow {
  id: string;
  name: string;
}

const columns = [{ key: "name", label: "Name", render: (row: TestRow) => row.name }];
const columnsWithId = [...columns, { key: "id", label: "ID", render: (row: TestRow) => row.id }];

const data: TestRow[] = [
  { id: "1", name: "Tool A" },
  { id: "2", name: "Tool B" },
];

describe("Table", () => {
  it("renders column headers", () => {
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        renderRowActions: () => null,
      }),
    );
    expect(screen.getByTestId("header-name")).toBeInTheDocument();
  });

  it("renders data rows", () => {
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        renderRowActions: () => null,
      }),
    );
    expect(screen.getByText("Tool A")).toBeInTheDocument();
    expect(screen.getByText("Tool B")).toBeInTheDocument();
  });

  it("shows no results message when data is empty", () => {
    render(
      React.createElement(Table<TestRow>, {
        data: [],
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        renderRowActions: () => null,
        emptyListMessage: "noJobsFoundMessage",
      }),
    );
    expect(screen.getByText("noJobsFoundMessage")).toBeInTheDocument();
  });

  it("calls onRowClick when a row cell without a link is clicked", () => {
    const onRowClick = vi.fn();
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        renderRowActions: () => null,
        onRowClick,
      }),
    );
    fireEvent.click(screen.getAllByTestId("body-name")[0], { bubbles: true });
    expect(onRowClick).toHaveBeenCalledWith(data[0]);
  });

  it("renders row links and uses in-app navigation for an unmodified click", () => {
    const onRowClick = vi.fn();
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns: columnsWithId,
        visibleColumns: ["name", "id"],
        getRowKey: (row) => row.id,
        getRowHref: (row) => `/items/${row.id}`,
        renderRowActions: () => null,
        onRowClick,
      }),
    );
    const link = screen.getByRole("link", { name: "Tool A" });
    expect(screen.getAllByRole("link")).toHaveLength(data.length * 2);
    expect(link).toHaveAttribute("href", "/items/1");
    fireEvent.click(link);
    expect(onRowClick).toHaveBeenCalledWith(data[0]);
    onRowClick.mockClear();
    fireEvent.click(screen.getByRole("link", { name: "1" }));
    expect(onRowClick).toHaveBeenCalledWith(data[0]);
  });

  it("calls onRowClick on Enter key", () => {
    const onRowClick = vi.fn();
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        renderRowActions: () => null,
        onRowClick,
      }),
    );
    fireEvent.keyDown(screen.getAllByRole("row")[1], { key: "Enter" });
    expect(onRowClick).toHaveBeenCalled();
  });

  it("renders selectable checkboxes when selectable=true", () => {
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        renderRowActions: () => null,
        selectable: true,
        selectedRows: [],
        onSelectionChange: vi.fn(),
      }),
    );
    expect(screen.getByTestId("select-all-checkbox")).toBeInTheDocument();
  });

  it("keeps row actions and selection usable with row links", () => {
    const onRowClick = vi.fn();
    const onSelectionChange = vi.fn();
    const onAction = vi.fn();
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        getRowHref: (row) => `/items/${row.id}`,
        renderRowActions: () =>
          React.createElement("button", { onClick: onAction, "data-testid": "row-action" }, "open"),
        selectable: true,
        selectedRows: [],
        onSelectionChange,
        onRowClick,
      }),
    );

    fireEvent.click(screen.getAllByTestId("row-action")[0]);
    fireEvent.click(screen.getByTestId("row-checkbox-1"));

    expect(onAction).toHaveBeenCalledOnce();
    expect(onSelectionChange).toHaveBeenCalledWith(["1"]);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("calls onSelectionChange when row checkbox changed", () => {
    const onSelectionChange = vi.fn();
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        renderRowActions: () => null,
        selectable: true,
        selectedRows: [],
        onSelectionChange,
      }),
    );
    const rowCheckbox = screen.getByTestId("row-checkbox-1");
    fireEvent.click(rowCheckbox);
    expect(onSelectionChange).toHaveBeenCalledWith(["1"]);
  });

  it("selects all when header checkbox clicked and none selected", () => {
    const onSelectionChange = vi.fn();
    render(
      React.createElement(Table<TestRow>, {
        data,
        columns,
        visibleColumns: ["name"],
        getRowKey: (row) => row.id,
        renderRowActions: () => null,
        selectable: true,
        selectedRows: [],
        onSelectionChange,
      }),
    );
    const selectAllCheckbox = screen.getByTestId("select-all-checkbox");
    fireEvent.click(selectAllCheckbox);
    expect(onSelectionChange).toHaveBeenCalledWith(["1", "2"]);
  });
});
