export interface SpecialMaterialsPricePayload {
  country: string;
  data: {
    id?: string;
    hsnCode: string;
    partName: string;
    partNumber: string;
    possibleJobTypes: string[];
    unitOfMeasurement: string;
    unitPrice: { l1: number; l2: number; l3: number };
  }[];
  deleted: string[];
}
