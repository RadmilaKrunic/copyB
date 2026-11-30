import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const analyticsMock = vi.hoisted(() => ({
  trackDocumentAction: vi.fn(),
  trackActionFailed: vi.fn(),
}));
vi.mock("@/analytics", async () => ({
  ...(await vi.importActual<Record<string, unknown>>("@/analytics")),
  useAnalytics: () => analyticsMock,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@bosch/react-frok", () => ({
  Icon: ({ iconName }: { iconName: string }) =>
    React.createElement("span", { "data-testid": `icon-${iconName}` }),
}));

vi.mock("../../../api/services/file/action", () => ({
  deleteFileFromServer: vi.fn().mockResolvedValue(undefined),
  downloadFileFromServer: vi.fn().mockResolvedValue(new Blob(["data"])),
}));

vi.mock("../../../api/services/jobs/action", () => ({
  deleteJobAttachment: vi.fn().mockResolvedValue([]),
}));

import DocumentFile from "./DocumentFile";
import { deleteFileFromServer, downloadFileFromServer } from "../../../api/services/file/action";

beforeEach(() => {
  vi.clearAllMocks();
});

function renderDocumentFile(props: Record<string, unknown> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    React.createElement(
      QueryClientProvider,
      { client: qc },
      React.createElement(DocumentFile, {
        name: "test.pdf",
        type: "INVOICE",
        fileId: "file-123",
        enableDownload: true,
        dataTestid: "test-doc",
        ...props,
      }),
    ),
  );
}

describe("DocumentFile", () => {
  interface RenderCase {
    name: string;
    props: Record<string, unknown>;
    getElement: () => HTMLElement;
  }

  it.each<RenderCase>([
    {
      name: "the document row",
      props: {},
      getElement: () => screen.getByTestId("document-file-test-doc"),
    },
    { name: "file name with type", props: {}, getElement: () => screen.getByText("test.pdf") },
    {
      name: "file name without type when type not provided",
      props: { type: undefined },
      getElement: () => screen.getByText("test.pdf"),
    },
    {
      name: "file size when provided",
      props: { size: 1048576 }, // 1MB
      getElement: () => screen.getByText(/1\.0 MB/),
    },
    {
      name: "delete button for deletable type",
      props: {},
      getElement: () => screen.getByTestId("delete-document-test-doc"),
    },
    {
      name: "document icon",
      props: {},
      getElement: () => screen.getByTestId("icon-document-plain"),
    },
  ])("renders $name", ({ props, getElement }) => {
    renderDocumentFile(props);
    expect(getElement()).toBeInTheDocument();
  });

  it("hides delete button when hideDelete=true", () => {
    renderDocumentFile({ hideDelete: true });
    expect(screen.queryByTestId("delete-document-test-doc")).not.toBeInTheDocument();
  });

  it("calls removeFile when provided and delete clicked", async () => {
    const removeFile = vi.fn();
    renderDocumentFile({ removeFile });
    await userEvent.click(screen.getByTestId("delete-document-test-doc"));
    expect(removeFile).toHaveBeenCalled();
  });

  it("disables delete and does not delete from the server when disableDelete=true", async () => {
    renderDocumentFile({ disableDelete: true });
    const deleteButton = screen.getByTestId("delete-document-test-doc");
    expect(deleteButton).toBeDisabled();
    await userEvent.click(deleteButton);
    expect(deleteFileFromServer).not.toHaveBeenCalled();
  });

  it("does not call removeFile when disableDelete=true", async () => {
    const removeFile = vi.fn();
    renderDocumentFile({ disableDelete: true, removeFile });
    await userEvent.click(screen.getByTestId("delete-document-test-doc"));
    expect(removeFile).not.toHaveBeenCalled();
  });

  it("keeps download working when disableDelete=true", async () => {
    renderDocumentFile({ disableDelete: true });
    await userEvent.click(screen.getByRole("button", { name: "Download document: test.pdf" }));
    expect(downloadFileFromServer).toHaveBeenCalledWith("file-123", "INVOICE", null);
  });

  it("deletes from the server when delete is enabled", async () => {
    renderDocumentFile();
    const deleteButton = screen.getByTestId("delete-document-test-doc");
    expect(deleteButton).toBeEnabled();
    await userEvent.click(deleteButton);
    await waitFor(() => expect(deleteFileFromServer).toHaveBeenCalledWith("file-123"));
  });

  it("passes sourceReferenceId to download api", async () => {
    renderDocumentFile({ sourceReferenceId: "source-456" });

    await userEvent.click(screen.getByRole("button", { name: "Download document: test.pdf" }));

    expect(downloadFileFromServer).toHaveBeenCalledWith("file-123", "INVOICE", "source-456");
    await waitFor(() =>
      expect(analyticsMock.trackDocumentAction).toHaveBeenCalledWith({
        documentAction: "downloaded",
        documentType: "invoice",
      }),
    );
  });

  it("passes null sourceReferenceId to download api when missing", async () => {
    renderDocumentFile();

    await userEvent.click(screen.getByRole("button", { name: "Download document: test.pdf" }));

    expect(downloadFileFromServer).toHaveBeenCalledWith("file-123", "INVOICE", null);
  });
});
