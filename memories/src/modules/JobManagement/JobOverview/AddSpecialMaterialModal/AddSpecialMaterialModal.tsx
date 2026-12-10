import { Button, Dialog } from "@bosch/react-frok";
import "./AddSpecialMaterialModal.scss";
import SpecialMaterialItem, { SpecialMaterial } from "./SpecialMeterialItem/SpecialMaterialItem";
import { useRef, useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useClickOutside } from "hooks/useClickOutside";
import { useSpecialMaterials } from "api/services/jobs/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { normalizePartNumber } from "../SparePartsRow/partNumberUtils";

const EMPTY_MATERIALS: SpecialMaterial[] = [];

interface AddSpecialMaterialModalProps {
  jobId: string | undefined;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  onAddMaterials?: (materials: SpecialMaterial[]) => void;
  existingPartNumbers?: Set<string>;
  existingRows?: ReadonlyArray<{ partNumber: string; position: string }>;
  jobType?: string;
  countryCode?: string;
}
export default function AddSpecialMaterialModal({
  isOpen,
  setIsOpen,
  onAddMaterials,
  existingPartNumbers,
  existingRows,
  countryCode,
}: Readonly<AddSpecialMaterialModalProps>) {
  const modalRef = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const [selectedMaterials, setSelectedMaterials] = useState<SpecialMaterial[]>([]);
  const queryClient = useQueryClient();

  const userData = queryClient.getQueryData<{ countryCode?: string }>(["user"]);

  const { data: materials = EMPTY_MATERIALS } = useSpecialMaterials(
    countryCode ?? userData?.countryCode ?? "",
  );
  const existingMaterials = useMemo(
    () =>
      new Set(
        (existingRows
          ? existingRows.filter((row) => row.position === "SM").map((row) => row.partNumber)
          : [...(existingPartNumbers ?? [])]
        ).map(normalizePartNumber),
      ),
    [existingPartNumbers, existingRows],
  );

  // Pre-select materials that already exist in the spare parts list
  useEffect(() => {
    if (isOpen) {
      setSelectedMaterials(
        materials.filter((m) => existingMaterials.has(normalizePartNumber(m.partNumber))),
      );
    }
  }, [isOpen, materials, existingMaterials]);

  const handleMaterialToggle = (material: SpecialMaterial, checked: boolean) => {
    if (
      existingMaterials.has(normalizePartNumber(material.partNumber)) ||
      !material.possibleJobTypes.length
    )
      return;
    setSelectedMaterials((prev) =>
      checked
        ? [...prev.filter((m) => m.id !== material.id), material]
        : prev.filter((m) => m.id !== material.id),
    );
  };

  const close = (reset = false) => {
    if (reset) setSelectedMaterials([]);
    setIsOpen(false);
  };

  const handleClose = () => close(true);

  const handleAdd = () => {
    if (onAddMaterials) {
      onAddMaterials(
        selectedMaterials.filter((m) => !existingMaterials.has(normalizePartNumber(m.partNumber))),
      );
    }
    close();
  };

  useClickOutside(modalRef, handleClose, isOpen);

  return (
    <Dialog
      ref={modalRef}
      open={isOpen}
      title={t("pleaseSelectASpecialMaterial")}
      modal={true}
      onClose={handleClose}
      className="add-special-material-modal"
    >
      <div className="modal-content-wrapper">
        <div className="items">
          {materials.map((material, index) => (
            <SpecialMaterialItem
              key={`${material.partNumber}-${index}`}
              material={material}
              isSelected={selectedMaterials.some((selected) => selected.id === material.id)}
              onToggle={handleMaterialToggle}
              isDisabled={
                existingMaterials.has(normalizePartNumber(material.partNumber)) ||
                !material.possibleJobTypes.length
              }
            />
          ))}
        </div>
        <div className="button-section">
          <Button
            mode="secondary"
            type="button"
            onClick={handleClose}
            data-testid="cancel-add-special-material-button"
          >
            {t("cancel")}
          </Button>

          <Button type="button" onClick={handleAdd} data-testid="add-special-material-button">
            {t("add")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
