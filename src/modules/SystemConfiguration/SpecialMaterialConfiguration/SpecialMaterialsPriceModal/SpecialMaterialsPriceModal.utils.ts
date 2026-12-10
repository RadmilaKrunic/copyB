import type Field from "@/components/generics/Field/GenericField.types";
import { mapValuesToAPI } from "@/components/generics/utils";
import { isSamePartNumber } from "@/modules/JobManagement/JobOverview/SparePartsRow/partNumberUtils";
import type { SpecialMaterial } from "@/modules/JobManagement/JobOverview/AddSpecialMaterialModal/SpecialMeterialItem/SpecialMaterialItem";
import { SpecialMaterialsPricePayload } from "@/api/services/systemConfiguration/systemConfiguration.types";

export interface SpecialMaterialEditRow {
  id: string;
  index: number;
  material?: SpecialMaterial;
  fields: Field[];
}

const getApiFieldName = (field: Field): string => {
  return field.fieldMapping?.originalName ?? field.name;
};

const createEditFields = (fields: Field[], index: number): Field[] => {
  const fieldPrefix = `specialMaterial#${index}_`;

  return fields.map((field) => ({
    ...field,
    name: `${fieldPrefix}${field.name}`,
    fieldMapping: {
      ...field.fieldMapping,
      originalName: field.fieldMapping?.originalName ?? field.name,
      nameStartsWith: fieldPrefix,
    },
  }));
};

export const createSpecialMaterialEditRows = (
  fields: Field[],
  materials: SpecialMaterial[],
): SpecialMaterialEditRow[] =>
  materials.map((material, index) => {
    return {
      id: `${material.id}-${index}`,
      index,
      material,
      fields: createEditFields(fields, index),
    };
  });

export const createEmptySpecialMaterialEditRow = (
  fields: Field[],
  index: number,
): SpecialMaterialEditRow => ({
  id: `new-${index}`,
  index,
  fields: createEditFields(fields, index),
});

export const getSpecialMaterialFieldValue = (material: SpecialMaterial, field: Field): unknown => {
  const fieldName = field.fieldMapping?.originalName ?? field.name;
  const fieldValues: Record<string, unknown> = {
    partNumber: material.partNumber,
    partName: material.partName,
    possibleJobTypes: material.possibleJobTypes,
    unitsOfMeasurement: material.unitOfMeasurement,
    unitPriceL1: material.unitPrice.l1,
    unitPriceL2: material.unitPrice.l2,
    unitPriceL3: material.unitPrice.l3,
    hsnCode: material.hsnCode,
    spacialMaterialId: material.id,
  };

  return fieldValues[fieldName] ?? "";
};

export const getDuplicatePartNumberFieldNames = (
  rows: SpecialMaterialEditRow[],
  values: Record<string, unknown>,
): Set<string> => {
  const partNumberFields = rows.flatMap((row) => {
    const field = row.fields.find((rowField) => getApiFieldName(rowField) === "partNumber");
    const value = field ? values[field.name] : undefined;

    return field && typeof value === "string" && value.trim()
      ? [{ fieldName: field.name, value: value.trim() }]
      : [];
  });
  const duplicateFieldNames = new Set<string>();

  partNumberFields.forEach((field, fieldIndex) => {
    if (
      partNumberFields.some(
        (otherField, otherFieldIndex) =>
          fieldIndex !== otherFieldIndex && isSamePartNumber(field.value, otherField.value),
      )
    ) {
      duplicateFieldNames.add(field.fieldName);
    }
  });

  return duplicateFieldNames;
};

const specialMaterialApiFields: Record<string, { map: string; parentMap: string[] }> = {
  hsnCode: { map: "hsnCode", parentMap: [] },
  partName: { map: "partName", parentMap: [] },
  partNumber: { map: "partNumber", parentMap: [] },
  possibleJobTypes: { map: "possibleJobTypes", parentMap: [] },
  unitsOfMeasurement: { map: "unitOfMeasurement", parentMap: [] },
  unitPriceL1: { map: "l1", parentMap: ["unitPrice"] },
  unitPriceL2: { map: "l2", parentMap: ["unitPrice"] },
  unitPriceL3: { map: "l3", parentMap: ["unitPrice"] },
};

export const mapSpecialMaterialsValuesToAPI = (
  values: Record<string, unknown>,
  rows: SpecialMaterialEditRow[],
  country: string,
  deleted: string[],
): SpecialMaterialsPricePayload => {
  const mappedFields = rows.flatMap((row) =>
    row.fields.flatMap((field) => {
      const apiField = specialMaterialApiFields[getApiFieldName(field)];
      if (!apiField) return [];

      return [
        {
          ...field,
          fieldMapping: {
            ...field.fieldMapping,
            map: apiField.map,
            parentMap: ["data#", ...apiField.parentMap],
            prefixes: ["specialMaterial#"],
          },
        },
      ];
    }),
  );
  const valuesForMapping = { ...values };
  for (const field of mappedFields) {
    if (valuesForMapping[field.name] === 0) valuesForMapping[field.name] = "0";
  }
  const mappedValues = mapValuesToAPI(valuesForMapping, mappedFields) as {
    data?: Record<string, unknown>[];
  };

  return {
    country,
    data: rows.map((row) => {
      const mappedMaterial = mappedValues.data?.[row.index] ?? {};
      const mappedPrices = (mappedMaterial.unitPrice as Record<string, unknown> | undefined) ?? {};
      const jobTypes = mappedMaterial.possibleJobTypes ?? [];

      return {
        ...(row.material?.id ? { id: row.material.id } : {}),
        hsnCode: mappedMaterial.hsnCode as string,
        partName: mappedMaterial.partName as string,
        partNumber: mappedMaterial.partNumber as string,
        possibleJobTypes: Array.isArray(jobTypes) ? (jobTypes as string[]) : [],
        unitOfMeasurement: mappedMaterial.unitOfMeasurement as string,
        unitPrice: {
          l1: Number(mappedPrices.l1),
          l2: Number(mappedPrices.l2),
          l3: Number(mappedPrices.l3),
        },
      };
    }),
    deleted,
  };
};
