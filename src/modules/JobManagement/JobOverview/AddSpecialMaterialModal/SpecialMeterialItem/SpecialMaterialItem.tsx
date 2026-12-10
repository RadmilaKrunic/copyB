import { Checkbox } from "@bosch/react-frok";
import "./SpecialMaterialItem.scss";
import { useTranslation } from "react-i18next";
import { useHasPermission } from "hooks/useHasPermission";
import { PERMISSIONS } from "utils/Permissions";

export interface SpecialMaterialPrices {
  l1: number;
  l2: number;
  l3: number;
}

export interface SpecialMaterial {
  id: string;
  partName: string;
  partNumber: string;
  possibleJobTypes: string[];
  unitOfMeasurement: string | null;
  unitPrice: SpecialMaterialPrices;
  hsnCode: string;
}

interface SpecialMaterialItemProps {
  material: SpecialMaterial;
  isSelected: boolean;
  onToggle: (material: SpecialMaterial, checked: boolean) => void;
  isDisabled?: boolean;
}

export default function SpecialMaterialItem({
  material,
  isSelected,
  onToggle,
  isDisabled = false,
}: Readonly<SpecialMaterialItemProps>) {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const hasPriceViewPermission = useHasPermission([PERMISSIONS.DIAGNOSTICS.CAN_VIEW_PRICES]);
  const jobTypes = material.possibleJobTypes.map((type) => t(type)).join(", ");

  const handleCheckboxChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (isDisabled) return;
    onToggle(material, event.target.checked);
  };

  return (
    <div className="special-material-item">
      <Checkbox
        id={`material-${material.partNumber}`}
        checked={isSelected}
        disabled={isDisabled}
        onChange={handleCheckboxChange}
      />
      <div className="item-data">
        <p className="data-title">{t("position")}</p>
        <p className="data-text">{t("specialMaterialPosition")}</p>
      </div>
      <div className="item-data">
        <p className="data-title">{t("partNumber")}</p>
        <p className="data-text">{material.partNumber}</p>
      </div>
      <div className="item-data">
        <p className="data-title">{t("description")}</p>
        <p className="data-text">{material.partName}</p>
      </div>
      <div className="item-data">
        <p className="data-title">{t("type")}</p>
        <p className="data-text data-text--type" title={jobTypes}>
          {jobTypes}
        </p>
      </div>
      <div className="item-data">
        <p className="data-title">{t("unitOfMeasurement")}</p>
        <p className="data-text">{material.unitOfMeasurement}</p>
      </div>
      {hasPriceViewPermission && (
        <div className="item-data">
          <p className="data-title">{t("unitPrice")}</p>
          <p className="data-text">{material.unitPrice.l1}</p>
        </div>
      )}
    </div>
  );
}
