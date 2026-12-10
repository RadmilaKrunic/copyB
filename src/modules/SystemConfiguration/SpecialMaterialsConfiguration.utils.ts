import type GenericForm from "../../components/generics/Form/GenericForm.types";

export function addAvailableCountriesToFormConfig(
  form: GenericForm | null,
  countryCodes: string[],
  countryChangeAction: string,
): GenericForm | null {
  if (!form) return null;

  const countryOptions = countryCodes.map((countryCode) => ({
    name: countryCode,
    value: countryCode,
  }));

  return {
    ...form,
    sections: form.sections
      .filter((section) => countryCodes.length !== 1 || section.name !== "specialMaterialsCountry")
      .map((section) => ({
        ...section,
        areas: section.areas.map((area) => ({
          ...area,
          fields: area.fields.map((field) =>
            field.name === "country"
              ? { ...field, options: countryOptions, onValueChange: countryChangeAction }
              : field,
          ),
        })),
      })),
  };
}
