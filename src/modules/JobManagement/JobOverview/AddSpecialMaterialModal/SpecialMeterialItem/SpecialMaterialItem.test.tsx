import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SpecialMaterialItem, { type SpecialMaterial } from "./SpecialMaterialItem";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { level?: string }) => {
      if (key === "specialMaterialPriceLevel") return options?.level;
      if (key === "COMMERCIAL_GOODWILL") return "Commercial goodwill";
      if (key === "CHARGEABLE") return "Chargeable";
      if (key === "specialMaterialPosition") return "SM";
      return key;
    },
  }),
}));

const useHasPermissionMock = vi.hoisted(() => vi.fn(() => true));
vi.mock("hooks/useHasPermission", () => ({
  useHasPermission: () => useHasPermissionMock(),
}));

vi.mock("@bosch/react-frok", () => ({
  Checkbox: ({
    checked,
    onChange,
    id,
    disabled,
  }: {
    checked: boolean;
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    id: string;
    disabled?: boolean;
  }) => <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={onChange} />,
}));

const material: SpecialMaterial = {
  id: "1",
  partName: "Special Part",
  partNumber: "PN-1",
  unitPrice: { l1: 99, l2: 125, l3: 0 },
  hsnCode: "H1",
  possibleJobTypes: ["COMMERCIAL_GOODWILL", "CHARGEABLE"],
  unitOfMeasurement: "",
};

describe("SpecialMaterialItem", () => {
  it("keeps the six columns in design order when type and unit of measurement are empty", () => {
    useHasPermissionMock.mockReturnValue(true);
    render(
      <SpecialMaterialItem
        material={{ ...material, possibleJobTypes: [] }}
        isSelected={false}
        onToggle={vi.fn()}
      />,
    );

    expect(
      screen.getAllByText(/^(position|partNumber|description|type|unitOfMeasurement|unitPrice)$/),
    ).toEqual([
      screen.getByText("position"),
      screen.getByText("partNumber"),
      screen.getByText("description"),
      screen.getByText("type"),
      screen.getByText("unitOfMeasurement"),
      screen.getByText("unitPrice"),
    ]);
    expect(screen.getByText("SM")).toBeInTheDocument();
  });

  it("displays all allowed job types as translated plain text, not a dropdown", () => {
    render(<SpecialMaterialItem material={material} isSelected={false} onToggle={vi.fn()} />);

    expect(screen.getByText("type")).toBeInTheDocument();
    const typeText = screen.getByText("Commercial goodwill, Chargeable");
    expect(typeText).toHaveClass("data-text--type");
    expect(typeText).toHaveAttribute("title", "Commercial goodwill, Chargeable");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("provides every translated type on hover for long lists", () => {
    render(
      <SpecialMaterialItem
        material={{
          ...material,
          possibleJobTypes: ["WARRANTY", "SERVICE_OFFERING", "CHARGEABLE", "COMMERCIAL_GOODWILL"],
        }}
        isSelected={false}
        onToggle={vi.fn()}
      />,
    );

    expect(
      screen.getByTitle("WARRANTY, SERVICE_OFFERING, Chargeable, Commercial goodwill"),
    ).toHaveTextContent("WARRANTY, SERVICE_OFFERING, Chargeable, Commercial goodwill");
  });

  it("renders the L1 price without rendering the API object as a child", () => {
    useHasPermissionMock.mockReturnValue(true);

    render(<SpecialMaterialItem material={material} isSelected={false} onToggle={vi.fn()} />);

    expect(screen.getByText("unitPrice")).toBeInTheDocument();
    expect(screen.getByText("99")).toBeInTheDocument();
    expect(screen.queryByText("125")).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(screen.getByText("unitOfMeasurement")).toBeInTheDocument();
  });

  it("renders the unit of measurement from the API", () => {
    render(
      <SpecialMaterialItem
        material={{ ...material, unitOfMeasurement: "0,2 ml" }}
        isSelected={false}
        onToggle={vi.fn()}
      />,
    );

    expect(screen.getByText("unitOfMeasurement")).toBeInTheDocument();
    expect(screen.getByText("0,2 ml")).toBeInTheDocument();
    expect(screen.getByText("position")).toBeInTheDocument();
  });

  it("hides price when user lacks price permission", () => {
    useHasPermissionMock.mockReturnValue(false);

    render(<SpecialMaterialItem material={material} isSelected={false} onToggle={vi.fn()} />);

    expect(screen.queryByText("unitPrice")).not.toBeInTheDocument();
    expect(screen.queryByText("L1: 99")).not.toBeInTheDocument();
    expect(screen.queryByText("L2: 125")).not.toBeInTheDocument();
    expect(screen.queryByText("L3: 0")).not.toBeInTheDocument();
  });

  it("calls onToggle on checkbox change", () => {
    useHasPermissionMock.mockReturnValue(true);
    const onToggle = vi.fn();

    render(<SpecialMaterialItem material={material} isSelected={false} onToggle={onToggle} />);

    fireEvent.click(screen.getByRole("checkbox"));

    expect(onToggle).toHaveBeenCalledWith(material, true);
  });

  it("prevents selecting an already-added material", () => {
    const onToggle = vi.fn();
    render(
      <SpecialMaterialItem
        material={material}
        isSelected={true}
        isDisabled={true}
        onToggle={onToggle}
      />,
    );

    expect(screen.getByRole("checkbox")).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onToggle).not.toHaveBeenCalled();
  });
});
