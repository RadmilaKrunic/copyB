import Area from "@/components/generics/Area/GenericArea.types";
import { Table, TableBody, TableCell, TableHead, TableRow } from "@bosch/react-frok";
import { useTranslation } from "react-i18next";
import "./SpecialMaterialsConfigTable.scss";
import {
  getCountryConfig,
  type CountryConfig,
} from "@/api/services/countryConfiguration/countryConfiguration";
import { HeaderUserData } from "@/api/services/header/action";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SpecialMaterial } from "@/modules/JobManagement/JobOverview/AddSpecialMaterialModal/SpecialMeterialItem/SpecialMaterialItem";
import { useFormikContext } from "formik";
import { searchSpecialMaterials } from "@/api/services/jobs/action";
import { DEFAULT_STALE_TIME_MS } from "@/utils/queryConstants";

function SpecialMaterialsConfigTable({ area }: Readonly<{ area: Area }>) {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const queryClient = useQueryClient();
  const { values } = useFormikContext<Record<string, unknown>>();

  const user = queryClient.getQueryData<HeaderUserData>(["user"]);
  const selectedCountry = values.country ? values.country : user?.countryCode || "";

  const { data: countryConfig } = useQuery<CountryConfig>({
    queryKey: ["countryConfiguration", selectedCountry],
    queryFn: () => getCountryConfig(selectedCountry as string),
    staleTime: 0,
    refetchOnMount: false,
    enabled: !!selectedCountry,
  });

  const { data: specialMaterialsList = [] } = useQuery<SpecialMaterial[]>({
    queryKey: ["specialMaterialsList", selectedCountry],
    queryFn: () => searchSpecialMaterials(selectedCountry as string),
    staleTime: DEFAULT_STALE_TIME_MS,
    refetchOnMount: false,
    enabled: !!selectedCountry,
  });

  return (
    <Table className="special-materials-config-table" data-area-name={area.name}>
      <TableHead>
        <TableRow>
          <TableCell header>{t("partNumber")}</TableCell>
          <TableCell header>{t("partName")}</TableCell>
          <TableCell header>{t("possibleJobTypes")}</TableCell>
          <TableCell header>{t("unitsOfMeasurement")}</TableCell>
          <TableCell header>{`${countryConfig?.currencySymbol} ${t("unitPriceL1")}`}</TableCell>
          <TableCell header>{`${countryConfig?.currencySymbol} ${t("unitPriceL2")}`}</TableCell>
          <TableCell header>{`${countryConfig?.currencySymbol} ${t("unitPriceL3")}`}</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {specialMaterialsList?.map((material) => (
          <TableRow key={material.partNumber}>
            <TableCell>{material.partNumber}</TableCell>
            <TableCell>{material.partName}</TableCell>
            <TableCell>
              {material.possibleJobTypes.map((jobType) => t(jobType)).join(", ")}
            </TableCell>
            <TableCell>{material.unitOfMeasurement}</TableCell>
            <TableCell>{material.unitPrice.l1}</TableCell>
            <TableCell>{material.unitPrice.l2}</TableCell>
            <TableCell>{material.unitPrice.l3}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default SpecialMaterialsConfigTable;
