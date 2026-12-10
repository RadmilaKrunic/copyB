import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type Field from "../../../components/generics/Field/GenericField.types";
import type GenericForm from "../../../components/generics/Form/GenericForm.types";
import type Section from "../../../components/generics/Section/GenericSection.types";
import { MessagesContext, type Message } from "../../../contexts/messagescontext";
import { addAvailableCountriesToFormConfig } from "../SpecialMaterialsConfiguration.utils";
import {
  createSpecialMaterialEditRows,
  mapSpecialMaterialsValuesToAPI,
} from "./SpecialMaterialsPriceModal/SpecialMaterialsPriceModal.utils";

const searchSpecialMaterialsMock = vi.hoisted(() => vi.fn());
const editSpecialMaterialsMock = vi.hoisted(() => vi.fn());
const getCountryConfigMock = vi.hoisted(() => vi.fn());

vi.mock("../../../api/services/jobs/action", () => ({
  searchSpecialMaterials: searchSpecialMaterialsMock,
}));
vi.mock("../../../api/services/systemConfiguration/action", () => ({
  editSpecialMaterials: editSpecialMaterialsMock,
}));
vi.mock("../../../api/services/countryConfiguration/countryConfiguration", () => ({
  getCountryConfig: getCountryConfigMock,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("../../../hooks/useFormInitialization", () => ({
  useFormInitialization: (formConfig: GenericForm | null) => {
    const allFields =
      formConfig?.sections.flatMap((section) =>
        section.areas.flatMap((area) =>
          area.fields.map((field) => ({
            ...field,
            fieldMapping: { originalName: field.name },
          })),
        ),
      ) || [];

    return {
      sections: formConfig?.sections || [],
      setSections: vi.fn(),
      initialFormValues: Object.fromEntries(allFields.map((field) => [field.name, ""])),
      allFields,
      setAllFields: vi.fn(),
      mandatoryFields: {},
      isInitialized: true,
    };
  },
}));

vi.mock("../../../components/generics/Section/GenericSection", async () => {
  const React = await import("react");
  const { GenericFormContext } = await import(
    "../../../components/generics/Form/GenericForm.context"
  );

  return {
    default: ({ section }: { section: Section }) => {
      const { actionCallbacks } = React.useContext(GenericFormContext);
      const actions = section.areas.flatMap((area) => area.actions || []);

      return (
        <div>
          <div>{section.name}</div>
          {section.areas
            .flatMap((area) => area.fields)
            .flatMap((field) => field.options ?? [])
            .map((option) => (
              <span key={String(option.value)}>{String(option.value)}</span>
            ))}
          {section.areas
            .flatMap((area) => area.fields)
            .filter((field) => field.name === "country")
            .flatMap((field) =>
              (field.options ?? []).map((option) => (
                <button
                  key={String(option.value)}
                  type="button"
                  data-testid={`country-option-${String(option.value)}`}
                  onClick={() => {
                    const onChange = actionCallbacks[field.onValueChange ?? ""] as
                      | ((value: string) => void)
                      | undefined;
                    onChange?.(String(option.value));
                  }}
                >
                  {String(option.value)}
                </button>
              )),
            )}
          {actions.map((action) => (
            <button
              key={action.name}
              type="button"
              onClick={() => {
                if (action.onAction) actionCallbacks[action.onAction]?.();
              }}
            >
              {action.name}
            </button>
          ))}
        </div>
      );
    },
  };
});

import SpecialMaterialsConfiguration from "./SpecialMaterialsConfiguration";

describe("SpecialMaterialsConfiguration", () => {
  it("hides the country section when only one country is available", () => {
    const createSection = (name: string): Section => ({
      name,
      isHidden: false,
      label: name,
      dependFieldCondition: "",
      position: 0,
      areas: [],
      actions: [],
      isSubSection: false,
      isAccordion: false,
      isTab: false,
    });
    const form = {
      name: "SpecialMaterialsConfiguration",
      formGroup: "SystemConfiguration",
      position: 0,
      sections: [
        createSection("specialMaterialsCountry"),
        createSection("specialMaterialsPriceMaintenance"),
      ],
      actions: [],
    } as GenericForm;

    const result = addAvailableCountriesToFormConfig(form, ["TR"], "onCountryChange");

    expect(result?.sections.map((section) => section.name)).toEqual([
      "specialMaterialsPriceMaintenance",
    ]);
  });

  it("renders price maintenance without level controls", async () => {
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    searchSpecialMaterialsMock.mockResolvedValue([]);
    editSpecialMaterialsMock.mockResolvedValue({});
    let resolveZaCountryConfig: (config: {
      diagnosticsConfiguration: { addSpecialMaterialsAllowed: boolean };
    }) => void = () => {};
    const pendingZaCountryConfig = new Promise<{
      diagnosticsConfiguration: { addSpecialMaterialsAllowed: boolean };
    }>((resolve) => {
      resolveZaCountryConfig = resolve;
    });
    getCountryConfigMock.mockImplementation((countryCode: string) =>
      countryCode === "ZA"
        ? pendingZaCountryConfig
        : Promise.resolve({ diagnosticsConfiguration: { addSpecialMaterialsAllowed: true } }),
    );
    const user = userEvent.setup();
    const setMessagesMock = vi.fn();
    const queryClient = new QueryClient();
    queryClient.setQueryData(["user"], { countryCode: "TR", availableCountries: ["TR", "ZA"] });
    queryClient.setQueryData(["countryConfiguration", "TR"], {
      diagnosticsConfiguration: { addSpecialMaterialsAllowed: true },
    });
    queryClient.setQueryData(
      ["specialMaterialsList", "TR"],
      [
        {
          id: "material-1",
          partName: "First material",
          partNumber: "SM-1001",
          unitPrice: { l1: 10, l2: 20, l3: 30 },
          hsnCode: "H1",
          possibleJobTypes: [],
          unitOfMeasurement: "piece",
        },
        {
          id: "material-2",
          partName: "Second material",
          partNumber: "SM-1002",
          unitPrice: { l1: 40, l2: 50, l3: 60 },
          hsnCode: "H2",
          possibleJobTypes: [],
          unitOfMeasurement: "",
        },
      ],
    );
    queryClient.setQueryData(["UIConfiguration", "TR"], {
      forms: [
        {
          name: "SpecialMaterialsConfiguration",
          formGroup: "SystemConfiguration",
          position: 0,
          sections: [
            {
              name: "specialMaterialsCountry",
              isHidden: false,
              label: "specialMaterialsCountry",
              dependFieldCondition: "",
              dependentFields: [],
              position: 0,
              areas: [
                {
                  name: "countrySelector",
                  label: "",
                  position: 0,
                  fields: [
                    {
                      name: "country",
                      label: "country",
                      type: "dropdown",
                      options: [],
                    },
                  ],
                  dependFieldCondition: "",
                  dependentFields: [],
                  actions: [],
                  isSubArea: false,
                },
              ],
              actions: [],
              isSubSection: false,
              isAccordion: false,
              isTab: false,
            } as Section,
            {
              name: "specialMaterialsPriceMaintenance",
              isHidden: false,
              label: "specialMaterialsPriceMaintenance",
              dependFieldCondition: "",
              dependentFields: [],
              position: 1,
              areas: [
                {
                  name: "SpecialMaterialsRulesArea",
                  label: "",
                  position: 1,
                  fields: [],
                  dependFieldCondition: "",
                  dependentFields: [],
                  actions: [
                    {
                      name: "adjustSpecialMaterialsPrice",
                      onAction: "adjustSpecialMaterialsPrice",
                    },
                  ],
                  isSubArea: false,
                },
                {
                  name: "specialMaterialsPriceTable",
                  label: "",
                  position: 1,
                  fields: [
                    {
                      name: "partNumber",
                      label: "partNumber",
                      type: "text",
                      isRequired: true,
                    },
                    {
                      name: "unitsOfMeasurement",
                      label: "unitsOfMeasurement",
                      type: "text",
                      isRequired: true,
                    },
                    { name: "hsnCode", label: "hsnCode", type: "text" },
                    { name: "partName", label: "partName", type: "text" },
                    ...[1, 2, 3].map((level) => ({
                      name: `unitPriceL${level}`,
                      label: `unitPriceL${level}`,
                      type: "number",
                    })),
                  ],
                  dependFieldCondition: "",
                  dependentFields: [],
                  actions: [],
                  isSubArea: false,
                },
              ],
              actions: [],
              isSubSection: false,
              isAccordion: false,
              isTab: false,
            } as Section,
          ],
          actions: [
            {
              name: "save",
              cssContainer: "right",
              onAction: "onSave",
              dependency: {
                shouldDisableSection: false,
                showAction: {
                  permissions: [],
                  statuses: [],
                  modes: [],
                  roles: [],
                  nonEmpty: [],
                },
              },
            },
          ],
        } as GenericForm,
        {
          name: "anotherForm",
          formGroup: "SystemConfiguration",
          position: 0,
          sections: [],
          actions: [],
        } as GenericForm,
      ],
    });

    render(
      <MessagesContext.Provider value={{ messages: [], setMessages: setMessagesMock }}>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <SpecialMaterialsConfiguration />
          </MemoryRouter>
        </QueryClientProvider>
      </MessagesContext.Provider>,
    );

    expect(screen.getByText("specialMaterialsPriceMaintenance")).toBeInTheDocument();
    expect(screen.getByTestId("country-option-TR")).toBeInTheDocument();
    expect(screen.getByTestId("country-option-ZA")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /level[123]SpecialMaterials/ }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "adjustSpecialMaterialsPrice" }));

    expect(screen.getByTestId("special-materials-price-modal")).toBeInTheDocument();
    expect(screen.getAllByTitle("unitsOfMeasurement")).toHaveLength(2);
    expect(screen.getAllByTitle("partNumber")).toHaveLength(2);
    expect(screen.getByDisplayValue("piece")).toBeInTheDocument();
    const partNumberInputs = screen.getAllByRole("textbox", { name: /partNumber/ });
    const unitsOfMeasurementInputs = screen.getAllByRole("textbox", {
      name: /unitsOfMeasurement/,
    });
    expect(partNumberInputs[0]).toHaveValue("SM-1001");
    expect(unitsOfMeasurementInputs[0]).toHaveValue("piece");
    expect(partNumberInputs[1]).toHaveValue("SM-1002");

    await user.click(screen.getByTestId("add-new-row-button"));

    const partNumberInputsAfterAdd = screen.getAllByRole("textbox", { name: /partNumber/ });
    const unitsOfMeasurementInputsAfterAdd = screen.getAllByRole("textbox", {
      name: /unitsOfMeasurement/,
    });
    expect(partNumberInputsAfterAdd).toHaveLength(3);
    expect(partNumberInputsAfterAdd[2]).toHaveValue("");
    expect(unitsOfMeasurementInputsAfterAdd[2]).toHaveValue("");

    await user.click(screen.getByTestId("save-button-special-materials-price-modal"));

    expect(screen.getAllByText("partNumber isRequired")).toHaveLength(1);
    expect(screen.getAllByText("unitsOfMeasurement isRequired")).toHaveLength(2);

    await user.type(partNumberInputsAfterAdd[2], "SM.1002");
    await user.click(screen.getByTestId("save-button-special-materials-price-modal"));

    expect(screen.queryByText("partNumber isRequired")).not.toBeInTheDocument();
    expect(screen.getAllByText("unitsOfMeasurement isRequired")).toHaveLength(2);
    expect(screen.getAllByText("specialMaterialPartNumberMustBeUnique")).toHaveLength(2);
    expect(editSpecialMaterialsMock).not.toHaveBeenCalled();

    await user.type(unitsOfMeasurementInputsAfterAdd[1], "box");
    await user.type(unitsOfMeasurementInputsAfterAdd[2], "set");
    fireEvent.change(screen.getAllByRole("textbox", { name: /partName/ })[2], {
      target: { value: "Third material" },
    });
    fireEvent.change(screen.getAllByRole("textbox", { name: /hsnCode/ })[2], {
      target: { value: "H3" },
    });
    fireEvent.change(screen.getAllByRole("textbox", { name: /unitPriceL1/ })[2], {
      target: { value: "0" },
    });
    fireEvent.change(screen.getAllByRole("textbox", { name: /unitPriceL2/ })[2], {
      target: { value: "0" },
    });
    fireEvent.change(screen.getAllByRole("textbox", { name: /unitPriceL3/ })[2], {
      target: { value: "0" },
    });
    await user.click(screen.getByTestId("save-button-special-materials-price-modal"));

    expect(screen.getAllByText("specialMaterialPartNumberMustBeUnique")).toHaveLength(2);
    expect(editSpecialMaterialsMock).not.toHaveBeenCalled();

    await user.clear(partNumberInputsAfterAdd[2]);
    await user.type(partNumberInputsAfterAdd[2], "SM-1003");
    await user.click(screen.getByTestId("delete-row-material-1-0"));
    expect(screen.getByText("confirmDeleteSpecialMaterial")).toBeInTheDocument();
    expect(screen.getByText("specialMaterialDeleteDescription")).toBeInTheDocument();
    expect(screen.getByDisplayValue("SM-1001")).toBeInTheDocument();
    await user.click(screen.getByText("confirm"));

    await user.click(screen.getByTestId("save-button-special-materials-price-modal"));

    await waitFor(() =>
      expect(editSpecialMaterialsMock).toHaveBeenCalledWith({
        country: "TR",
        data: [
          {
            id: "material-2",
            hsnCode: "H2",
            partName: "Second material",
            partNumber: "SM-1002",
            possibleJobTypes: [],
            unitOfMeasurement: "box",
            unitPrice: { l1: 40, l2: 50, l3: 60 },
          },
          {
            hsnCode: "H3",
            partName: "Third material",
            partNumber: "SM-1003",
            possibleJobTypes: [],
            unitOfMeasurement: "set",
            unitPrice: { l1: 0, l2: 0, l3: 0 },
          },
        ],
        deleted: ["material-1"],
      }),
    );
    const successMessageUpdater = setMessagesMock.mock.calls[0]?.[0] as (
      previousMessages: Message[],
    ) => Message[];
    expect(successMessageUpdater([])).toEqual([
      { text: "specialMaterialsSavedSuccessfully", type: "success", duration: 3000 },
    ]);

    await user.click(screen.getByTestId("country-option-ZA"));
    await waitFor(() => expect(searchSpecialMaterialsMock).toHaveBeenLastCalledWith("ZA"));
    await waitFor(() => expect(getCountryConfigMock).toHaveBeenCalledWith("ZA"));
    expect(screen.queryByText("specialMaterialsPriceMaintenance")).not.toBeInTheDocument();
    resolveZaCountryConfig({ diagnosticsConfiguration: { addSpecialMaterialsAllowed: false } });
    expect(await screen.findByText("specialMaterialsNotAllowed")).toBeInTheDocument();
    expect(screen.queryByText("specialMaterialsPriceMaintenance")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "adjustSpecialMaterialsPrice" }),
    ).not.toBeInTheDocument();
    const warningBanner = screen.getByTestId("special-materials-not-allowed");
    expect(warningBanner).toHaveTextContent("specialMaterialsNotAllowed");
  }, 30000);

  it("maps tier prices to nested API values, including zero", () => {
    const fields: Field[] = [1, 2, 3].map((level) => ({
      name: `unitPriceL${level}`,
      label: `unitPriceL${level}`,
      type: "number",
      fieldMapping: { originalName: `unitPriceL${level}` },
    }));
    const rows = createSpecialMaterialEditRows(fields, [
      {
        id: "material-1",
        partName: "Grease Tube",
        partNumber: "SM-1001",
        unitPrice: { l1: 5, l2: 6, l3: 7 },
        hsnCode: "1",
        possibleJobTypes: [],
        unitOfMeasurement: "5 ml",
      },
    ]);

    const payload = mapSpecialMaterialsValuesToAPI(
      {
        "specialMaterial#0_unitPriceL1": 0,
        "specialMaterial#0_unitPriceL2": "2.5",
        "specialMaterial#0_unitPriceL3": 3,
      },
      rows,
      "TR",
      [],
    );

    expect(payload.data[0].unitPrice).toEqual({ l1: 0, l2: 2.5, l3: 3 });
  });
});
