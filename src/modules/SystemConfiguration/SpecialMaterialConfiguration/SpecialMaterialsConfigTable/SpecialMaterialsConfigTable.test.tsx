import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Formik } from "formik";
import type Area from "@/components/generics/Area/GenericArea.types";
import SpecialMaterialsConfigTable from "./SpecialMaterialsConfigTable";

const getCountryConfigMock = vi.hoisted(() => vi.fn());

vi.mock("@/api/services/countryConfiguration/countryConfiguration", () => ({
  getCountryConfig: getCountryConfigMock,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        WARRANTY: "Warranty",
        SERVICE_OFFERING: "PRO Service",
        CHARGEABLE: "Chargeable",
        SPECIAL_CONTRACT: "Special contract",
        COMMERCIAL_GOODWILL: "Commercial goodwill",
      })[key] ?? key,
  }),
}));

vi.mock("@bosch/react-frok", () => ({
  Table: ({
    children,
    ...props
  }: Readonly<{
    children: ReactNode;
    className?: string;
    "data-area-name"?: string;
  }>) => <table {...props}>{children}</table>,
  TableHead: ({ children }: Readonly<{ children: ReactNode }>) => <thead>{children}</thead>,
  TableBody: ({ children }: Readonly<{ children: ReactNode }>) => <tbody>{children}</tbody>,
  TableRow: ({ children }: Readonly<{ children: ReactNode }>) => <tr>{children}</tr>,
  TableCell: ({ children, header }: Readonly<{ children: ReactNode; header?: boolean }>) =>
    header ? <th>{children}</th> : <td>{children}</td>,
}));

const area = {
  name: "specialMaterialsConfigTable",
  label: "",
  position: 1,
  fields: [],
  dependFieldCondition: "",
  dependentFields: [],
  actions: [],
  isSubArea: false,
} satisfies Area;

function renderTable() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(["user"], { countryCode: "TR" });
  queryClient.setQueryData(["countryConfiguration", "TR"], { currencySymbol: "$" });
  queryClient.setQueryData(["countryConfiguration", "ZA"], { currencySymbol: "Z$" });
  queryClient.setQueryData(
    ["specialMaterialsList", "TR"],
    [
      {
        id: "material-1",
        partNumber: "SM-1001",
        partName: "Petrol",
        possibleJobTypes: [
          "WARRANTY",
          "SERVICE_OFFERING",
          "CHARGEABLE",
          "SPECIAL_CONTRACT",
          "COMMERCIAL_GOODWILL",
        ],
        unitOfMeasurement: "piece",
        unitPrice: { l1: 10, l2: 20, l3: 30 },
        hsnCode: "",
        positionType: "",
      },
      ...Array.from({ length: 4 }, (_, index) => ({
        id: `material-${index + 2}`,
        partNumber: `SM-100${index + 2}`,
        partName: `Material ${index + 2}`,
        possibleJobTypes: [],
        unitOfMeasurement: "piece",
        unitPrice: { l1: 10, l2: 20, l3: 30 },
        hsnCode: "",
        positionType: "",
      })),
    ],
  );
  queryClient.setQueryData(
    ["specialMaterialsList", "ZA"],
    [
      {
        id: "za-material-1",
        partNumber: "ZA-2001",
        partName: "South Africa material",
        possibleJobTypes: [],
        unitOfMeasurement: "set",
        unitPrice: { l1: 40, l2: 50, l3: 60 },
        hsnCode: "",
        positionType: "",
      },
    ],
  );

  return render(
    <QueryClientProvider client={queryClient}>
      <Formik initialValues={{ country: "TR" }} onSubmit={() => {}}>
        {({ setFieldValue }) => (
          <>
            <button type="button" onClick={() => void setFieldValue("country", "ZA")}>
              ZA
            </button>
            <SpecialMaterialsConfigTable area={area} />
          </>
        )}
      </Formik>
    </QueryClientProvider>,
  );
}

describe("SpecialMaterialsConfigTable", () => {
  it("renders materials for the selected country", async () => {
    const user = userEvent.setup();
    getCountryConfigMock.mockImplementation(async (countryCode: string) => ({
      currencySymbol: countryCode === "ZA" ? "R" : "$",
    }));
    renderTable();

    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "partNumber",
      "partName",
      "possibleJobTypes",
      "unitsOfMeasurement",
      "$ unitPriceL1",
      "$ unitPriceL2",
      "$ unitPriceL3",
    ]);

    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(6);
    expect(within(rows[1]).getByText("SM-1001")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Petrol")).toBeInTheDocument();
    expect(
      within(rows[1]).getByText(
        "Warranty, PRO Service, Chargeable, Special contract, Commercial goodwill",
      ),
    ).toBeInTheDocument();
    expect(within(rows[5]).getByText("SM-1005")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "ZA" }));
    expect(await screen.findByText("ZA-2001")).toBeInTheDocument();
    expect(screen.queryByText("SM-1001")).not.toBeInTheDocument();
    expect(await screen.findByText("R unitPriceL1")).toBeInTheDocument();
    expect(getCountryConfigMock).toHaveBeenCalledWith("ZA");
  });
});
