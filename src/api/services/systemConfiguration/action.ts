import axiosClient from "@/api/axios-client/axiosClient";
import type { SpecialMaterialsPricePayload } from "@/api/services/systemConfiguration/systemConfiguration.types";

export const editSpecialMaterials = async (payload: SpecialMaterialsPricePayload) => {
  try {
    const response = await axiosClient.post("/v1/special-materials/edit", payload);
    return response.data;
  } catch (error) {
    console.error("Error editing special materials:", error);
    throw error;
  }
};
