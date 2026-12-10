import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import AddSpecialMaterialModal from "./AddSpecialMaterialModal";
import type { SpecialMaterial } from "./SpecialMeterialItem/SpecialMaterialItem";
import { useClickOutside } from "hooks/useClickOutside";
import { useSpecialMaterials } from "api/services/jobs/hooks";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("hooks/useClickOutside", () => ({
  useClickOutside: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    getQueryData: () => ({ countryCode: "ZA" }),
  }),
}));

const materialsMock: SpecialMaterial[] = [
  {
    id: "1",
    partName: "Mat One",
    partNumber: "PN-1",
    unitPrice: { l1: 10, l2: 15, l3: 20 },
    hsnCode: "H1",
    possibleJobTypes: ["CHARGEABLE", "WARRANTY"],
    unitOfMeasurement: "",
  },
  {
    id: "2",
    partName: "Mat Two",
    partNumber: "PN-2",
    unitPrice: { l1: 20, l2: 25, l3: 30 },
    hsnCode: "H2",
    possibleJobTypes: ["CHARGEABLE"],
    unitOfMeasurement: "10 ml",
  },
];

vi.mock("api/services/jobs/hooks", () => ({
  useSpecialMaterials: vi.fn(() => ({ data: materialsMock })),
}));

vi.mock("@bosch/react-frok", () => ({
  Dialog: ({
    open,
    children,
    title,
    onClose,
  }: {
    open: boolean;
    children: React.ReactNode;
    title: string;
    onClose: () => void;
  }) =>
    open ? (
      <div>
        <div>{title}</div>
        <button type="button" onClick={onClose}>
          Close
        </button>
        {children}
      </div>
    ) : null,
  Button: ({
    children,
    onClick,
    "data-testid": dataTestId,
  }: {
    children: React.ReactNode;
    onClick: () => void;
    "data-testid"?: string;
  }) => (
    <button type="button" data-testid={dataTestId} onClick={onClick}>
      {children}
    </button>
  ),
}));

vi.mock("./SpecialMeterialItem/SpecialMaterialItem", () => ({
  default: ({
    material,
    isSelected,
    onToggle,
    isDisabled,
  }: {
    material: SpecialMaterial;
    isSelected: boolean;
    onToggle: (material: SpecialMaterial, checked: boolean) => void;
    isDisabled?: boolean;
  }) => (
    <button type="button" disabled={isDisabled} onClick={() => onToggle(material, !isSelected)}>
      {material.partNumber}:{String(isSelected)}
    </button>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AddSpecialMaterialModal", () => {
  it.each(["SP", "SM"])("checks duplicate part numbers only at SM position, not %s", (position) => {
    const onAddMaterials = vi.fn();
    render(
      <AddSpecialMaterialModal
        jobId="J-1"
        isOpen={true}
        setIsOpen={vi.fn()}
        onAddMaterials={onAddMaterials}
        existingPartNumbers={new Set(["PN-1"])}
        existingRows={[{ partNumber: "P.N 1", position }]}
      />,
    );

    const isDuplicate = position === "SM";
    const materialButton = screen.getByText(`PN-1:${String(isDuplicate)}`);
    if (isDuplicate) {
      expect(materialButton).toBeDisabled();
    } else {
      expect(materialButton).toBeEnabled();
      fireEvent.click(materialButton);
    }
    fireEvent.click(screen.getByTestId("add-special-material-button"));
    expect(onAddMaterials).toHaveBeenCalledWith(isDuplicate ? [] : [materialsMock[0]]);
  });

  it("uses the job country instead of the logged-in user's country for the material catalog", () => {
    render(
      <AddSpecialMaterialModal jobId="J-1" countryCode="TR" isOpen={true} setIsOpen={vi.fn()} />,
    );

    expect(useSpecialMaterials).toHaveBeenCalledWith("TR");
  });

  it("offers materials with other repair types and disables normalized duplicates", () => {
    const onAddMaterials = vi.fn();
    render(
      <AddSpecialMaterialModal
        jobId="J-1"
        jobType="WARRANTY"
        isOpen={true}
        setIsOpen={vi.fn()}
        onAddMaterials={onAddMaterials}
        existingPartNumbers={new Set(["P.N 2"])}
      />,
    );

    expect(screen.getByText("PN-2:true")).toBeDisabled();
    fireEvent.click(screen.getByText("PN-2:true"));
    fireEvent.click(screen.getByText("PN-1:false"));
    fireEvent.click(screen.getByTestId("add-special-material-button"));
    expect(onAddMaterials).toHaveBeenCalledWith([materialsMock[0]]);
  });

  it("preselects materials that already exist", () => {
    render(
      <AddSpecialMaterialModal
        jobId="J-1"
        isOpen={true}
        setIsOpen={vi.fn()}
        existingPartNumbers={new Set(["PN-2"])}
      />,
    );

    expect(screen.getByText("PN-2:true")).toBeInTheDocument();
    expect(screen.getByText("PN-2:true")).toBeDisabled();
  });

  it("allows a chargeable-only material on a warranty job without adding existing selections again", () => {
    const onAddMaterials = vi.fn();
    render(
      <AddSpecialMaterialModal
        jobId="J-1"
        jobType="WARRANTY"
        isOpen={true}
        setIsOpen={vi.fn()}
        onAddMaterials={onAddMaterials}
        existingPartNumbers={new Set(["PN-1"])}
      />,
    );

    fireEvent.click(screen.getByText("PN-2:false"));
    fireEvent.click(screen.getByTestId("add-special-material-button"));
    expect(onAddMaterials).toHaveBeenCalledWith([materialsMock[1]]);
  });

  it("adds selected materials and closes modal", () => {
    const onAddMaterials = vi.fn();
    const setIsOpen = vi.fn();

    render(
      <AddSpecialMaterialModal
        jobId="J-1"
        isOpen={true}
        setIsOpen={setIsOpen}
        onAddMaterials={onAddMaterials}
      />,
    );

    fireEvent.click(screen.getByText("PN-1:false"));
    fireEvent.click(screen.getByText("PN-2:false"));
    fireEvent.click(screen.getByTestId("add-special-material-button"));

    expect(onAddMaterials).toHaveBeenCalledTimes(1);
    expect(onAddMaterials).toHaveBeenCalledWith(materialsMock);
    expect(setIsOpen).toHaveBeenCalledWith(false);
  });

  it.each(["cancel", "close", "outside"])(
    "discards unsaved selections on %s and resets when reopened",
    (closeMethod) => {
      const onAddMaterials = vi.fn();
      const setIsOpen = vi.fn();
      const props = {
        jobId: "J-1",
        setIsOpen,
        onAddMaterials,
        existingPartNumbers: new Set(["PN-2"]),
      };
      const { rerender } = render(<AddSpecialMaterialModal {...props} isOpen={true} />);

      fireEvent.click(screen.getByText("PN-1:false"));
      if (closeMethod === "outside") {
        const calls = vi.mocked(useClickOutside).mock.calls;
        act(() => {
          calls[calls.length - 1][1]();
        });
      } else {
        fireEvent.click(
          closeMethod === "cancel"
            ? screen.getByTestId("cancel-add-special-material-button")
            : screen.getByRole("button", { name: "Close" }),
        );
      }

      expect(onAddMaterials).not.toHaveBeenCalled();
      expect(setIsOpen).toHaveBeenCalledWith(false);

      rerender(<AddSpecialMaterialModal {...props} isOpen={false} />);
      rerender(
        <AddSpecialMaterialModal {...props} isOpen={true} existingPartNumbers={new Set()} />,
      );

      expect(screen.getByText("PN-1:false")).toBeInTheDocument();
      expect(screen.getByText("PN-2:false")).toBeInTheDocument();
    },
  );
});
