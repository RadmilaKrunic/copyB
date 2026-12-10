import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type Area from "@/components/generics/Area/GenericArea.types";
import type Field from "@/components/generics/Field/GenericField.types";
import SpecialMaterialConfigurationArea from "./SpecialMaterialsConfigurationArea";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/components/ui/ConfigurationToggleRow/ConfigurationToggleRow", () => ({
  default: ({
    title,
    description,
    iconName,
    toggleField,
  }: {
    title: string;
    description: string;
    iconName: string;
    toggleField?: { name: string };
  }) => (
    <div
      data-testid="configuration-toggle-row"
      data-title={title}
      data-description={description}
      data-icon-name={iconName}
      data-toggle-field={toggleField?.name ?? ""}
    />
  ),
}));

const makeArea = (fields: Field[] = []): Area => ({
  name: "specialMaterialsConfiguration",
  label: "",
  position: 1,
  fields,
  dependFieldCondition: "",
  dependentFields: [],
  actions: [],
  isSubArea: false,
});

describe("SpecialMaterialConfigurationArea", () => {
  it("forwards translated labels, the icon, and the first matching toggle field", () => {
    const area = makeArea([
      { name: "toggleSpecialMaterialsLegacy", label: "", type: "toggle" },
      { name: "toggleSpecialMaterials", label: "", type: "toggle" },
    ]);

    render(<SpecialMaterialConfigurationArea area={area} />);

    const row = screen.getByTestId("configuration-toggle-row");
    expect(row).toHaveAttribute("data-title", "toggleSpecialMaterialsTitle");
    expect(row).toHaveAttribute("data-description", "toggleSpecialMaterialsDescription");
    expect(row).toHaveAttribute("data-icon-name", "components");
    expect(row).toHaveAttribute("data-toggle-field", "toggleSpecialMaterialsLegacy");
  });

  it("renders without a toggle field when no field matches", () => {
    render(<SpecialMaterialConfigurationArea area={makeArea()} />);

    expect(screen.getByTestId("configuration-toggle-row")).toHaveAttribute("data-toggle-field", "");
  });
});
