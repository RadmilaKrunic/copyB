import "./SpecialMaterialsPriceModal.scss";
import { Button, Dialog, Icon } from "@bosch/react-frok";
import { useContext, useEffect, useRef, useState } from "react";
import { useFormikContext, type FormikErrors } from "formik";
import { useTranslation } from "react-i18next";
import type Field from "@/components/generics/Field/GenericField.types";
import GenericField from "@/components/generics/Field/GenericField";
import type { useActionWithValidation } from "@/hooks/useActionWithValidation";
import {
  createEmptySpecialMaterialEditRow,
  getDuplicatePartNumberFieldNames,
  getSpecialMaterialFieldValue,
  mapSpecialMaterialsValuesToAPI,
  type SpecialMaterialEditRow,
} from "./SpecialMaterialsPriceModal.utils";
import { useEditSpecialMaterials } from "@/api/services/systemConfiguration/hooks";
import { MessagesContext } from "@/contexts/messagescontext";

interface SpecialMaterialsPriceModalProps {
  isOpen: boolean;
  onClose: () => void;
  saveActionName: string;
  handleActionWithValidation: ReturnType<typeof useActionWithValidation>;
  country: string;
  editRows: SpecialMaterialEditRow[];
  fieldTemplates: Field[];
  onAddFields: (fields: Field[]) => void;
  onRemoveFields: (fields: Field[]) => void;
}

function SpecialMaterialsPriceModal({
  isOpen,
  onClose,
  saveActionName,
  handleActionWithValidation,
  country,
  editRows,
  fieldTemplates,
  onAddFields,
  onRemoveFields,
}: Readonly<SpecialMaterialsPriceModalProps>) {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const { setMessages } = useContext(MessagesContext);
  const { values, setErrors, setTouched, setFieldValue } =
    useFormikContext<Record<string, unknown>>();

  const [editableRows, setEditableRows] = useState(editRows);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [pendingDeleteRow, setPendingDeleteRow] = useState<SpecialMaterialEditRow | null>(null);
  const [showDuplicatePartNumberErrors, setShowDuplicatePartNumberErrors] = useState(false);
  const nextRowIndex = useRef(editRows.length);
  const duplicatePartNumberFieldNames = showDuplicatePartNumberErrors
    ? getDuplicatePartNumberFieldNames(editableRows, values)
    : new Set<string>();

  useEffect(() => {
    if (!isOpen) return;

    setEditableRows(editRows);
    setDeletedIds([]);
    nextRowIndex.current = editRows.length;
    for (const row of editRows) {
      if (!row.material) continue;
      for (const field of row.fields) {
        void setFieldValue(field.name, getSpecialMaterialFieldValue(row.material, field), false);
      }
    }
  }, [editRows, isOpen, setFieldValue]);

  const editSpecialMaterialsMutation = useEditSpecialMaterials({
    onSuccess: () => {
      setMessages((previousMessages) => [
        ...previousMessages,
        { text: t("specialMaterialsSavedSuccessfully"), type: "success", duration: 3000 },
      ]);
      onClose();
    },
    onError: () => {
      setMessages((previousMessages) => [
        ...previousMessages,
        { text: t("errorSaveSpecialMaterials"), type: "error", duration: 3000 },
      ]);
    },
  });

  const handleSave = () => {
    const duplicateFieldNames = getDuplicatePartNumberFieldNames(editableRows, values);
    setShowDuplicatePartNumberErrors(duplicateFieldNames.size > 0);

    void handleActionWithValidation(
      saveActionName,
      values,
      {
        setErrors: (errors) => setErrors(errors as FormikErrors<Record<string, unknown>>),
        setTouched,
      },
      () => {
        if (duplicateFieldNames.size > 0) return;

        const apiPayload = mapSpecialMaterialsValuesToAPI(
          values,
          editableRows,
          country,
          deletedIds,
        );
        editSpecialMaterialsMutation.mutate(apiPayload);
      },
    );
  };

  const handleAddRow = () => {
    const newRow = createEmptySpecialMaterialEditRow(fieldTemplates, nextRowIndex.current);
    nextRowIndex.current += 1;
    for (const field of newRow.fields) {
      void setFieldValue(field.name, "", false);
    }
    setEditableRows((currentRows) => [...currentRows, newRow]);
    onAddFields(newRow.fields);
  };

  const handleDeleteRow = (row: SpecialMaterialEditRow) => {
    setEditableRows((currentRows) => currentRows.filter((currentRow) => currentRow.id !== row.id));
    onRemoveFields(row.fields);
    const materialId = row.material?.id;
    if (materialId) setDeletedIds((currentIds) => [...currentIds, materialId]);
    setPendingDeleteRow(null);
  };

  return (
    <>
      <Dialog
        modal
        open={isOpen && !pendingDeleteRow}
        title={t("editSpecialMaterialsPrice")}
        data-testid="special-materials-price-modal"
        onClose={onClose}
        className="special-materials-price-modal"
      >
        <p>{t("infoSpecialMaterialsRuleChange")}</p>

        {editableRows.map((row) => (
          <div className="special-materials-edit-fields-row" key={row.id}>
            {row.fields.map((field) => (
              <div className="special-materials-edit-field" key={field.name}>
                <GenericField field={field} title={t(field.label)} />
                {duplicatePartNumberFieldNames.has(field.name) && (
                  <div className="text-input-error-message">
                    {t("specialMaterialPartNumberMustBeUnique")}
                  </div>
                )}
              </div>
            ))}
            <button
              className="delete-btn"
              onClick={() => setPendingDeleteRow(row)}
              aria-label={`Delete ${row.material?.partNumber ?? row.id} row`}
              data-testid={`delete-row-${row.id}`}
              type="button"
            >
              <Icon iconName="delete" aria-hidden="true" />
            </button>
          </div>
        ))}

        <Button
          type="button"
          mode="tertiary"
          icon="add"
          onClick={handleAddRow}
          data-testid="add-new-row-button"
        >
          {t("addNewSpecialMaterial")}
        </Button>

        <div className="special-materials-price-modal__actions">
          <Button
            onClick={() => {
              onClose();
            }}
            mode="secondary"
            data-testid="cancel-button-special-materials-price-modal"
            className="special-materials-price-modal__button"
          >
            {t("cancel")}
          </Button>
          <Button
            onClick={handleSave}
            mode="primary"
            data-testid="save-button-special-materials-price-modal"
            className="special-materials-price-modal__button"
            disabled={editSpecialMaterialsMutation.isPending}
          >
            {t("save")}
          </Button>
        </div>
      </Dialog>
      <Dialog
        modal
        open={isOpen && !!pendingDeleteRow}
        title={t("confirmDeleteSpecialMaterial")}
        aria-describedby="special-material-delete-description"
        onClose={() => setPendingDeleteRow(null)}
      >
        <p id="special-material-delete-description">{t("specialMaterialDeleteDescription")}</p>
        <div className="special-materials-price-modal__actions">
          <Button type="button" mode="secondary" onClick={() => setPendingDeleteRow(null)}>
            {t("cancel")}
          </Button>
          <Button
            type="button"
            mode="primary"
            onClick={() => {
              if (pendingDeleteRow) handleDeleteRow(pendingDeleteRow);
            }}
          >
            {t("confirm")}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export default SpecialMaterialsPriceModal;
