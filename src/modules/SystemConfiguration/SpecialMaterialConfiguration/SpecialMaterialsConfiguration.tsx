import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useBreadcrumbs } from "hooks/useBreadcrumbs";
import { Form, Formik } from "formik";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ActivityIndicator, Notification } from "@bosch/react-frok";
import "./SpecialMaterialsConfiguration.scss";
import GenericSection from "../../../components/generics/Section/GenericSection";
import Field from "../../../components/generics/Field/GenericField.types";
import { GenericFormContext } from "../../../components/generics/Form/GenericForm.context";
import GenericForm from "../../../components/generics/Form/GenericForm.types";
import { useFormInitialization } from "../../../hooks/useFormInitialization";
import { getAvailableCountryCodes } from "../../../hooks/useUIConfiguration";
import { addAvailableCountriesToFormConfig } from "../SpecialMaterialsConfiguration.utils";
import { useFormValidation } from "../../../components/generics/Form/useFormValidation";
import { useActionWithValidation } from "../../../hooks/useActionWithValidation";
import { HeaderUserData } from "../../../api/services/header/action";
import {
  getCountryConfig,
  type CountryConfig,
} from "../../../api/services/countryConfiguration/countryConfiguration";
import { searchSpecialMaterials } from "../../../api/services/jobs/action";
import { DEFAULT_STALE_TIME_MS } from "../../../utils/queryConstants";
import SpecialMaterialsPriceModal from "./SpecialMaterialsPriceModal/SpecialMaterialsPriceModal";
import { createSpecialMaterialEditRows } from "./SpecialMaterialsPriceModal/SpecialMaterialsPriceModal.utils";

function SpecialMaterialsConfiguration() {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  useBreadcrumbs([{ label: t("specialMaterials"), href: "/special-materials" }]);
  const queryClient = useQueryClient();

  const user = queryClient.getQueryData<HeaderUserData>(["user"]);
  const [selectedCountry, setSelectedCountry] = useState(user?.countryCode ?? "");
  const countryCode = selectedCountry || user?.countryCode || "";

  const { data: specialMaterialsList = [] } = useQuery({
    queryKey: ["specialMaterialsList", countryCode],
    queryFn: () => searchSpecialMaterials(countryCode),
    staleTime: DEFAULT_STALE_TIME_MS,
    refetchOnMount: false,
    enabled: !!countryCode,
  });
  const { data: countryConfig, isFetching: isCountryConfigFetching } = useQuery<CountryConfig>({
    queryKey: ["countryConfiguration", countryCode],
    queryFn: () => getCountryConfig(countryCode),
    staleTime: 0,
    refetchOnMount: false,
    enabled: !!countryCode,
  });
  const isSpecialMaterialsNotAllowed =
    !isCountryConfigFetching &&
    countryConfig?.diagnosticsConfiguration?.addSpecialMaterialsAllowed === false;
  const shouldShowPriceMaintenance = !isCountryConfigFetching && !isSpecialMaterialsNotAllowed;

  const uiConfiguration = queryClient.getQueryData<{ forms: GenericForm[] }>([
    "UIConfiguration",
    user?.countryCode,
  ]);

  const configuredForm =
    uiConfiguration?.forms.find((form) => form.name === "SpecialMaterialsConfiguration") || null;
  const formConfig = useMemo(
    () =>
      addAvailableCountriesToFormConfig(
        configuredForm,
        getAvailableCountryCodes(user),
        "onSpecialMaterialsCountryChange",
      ),
    [configuredForm, user],
  );
  const { sections, initialFormValues, allFields, setAllFields, mandatoryFields, isInitialized } =
    useFormInitialization(formConfig);

  const [isSpecialMaterialsPriceModalOpen, setIsSpecialMaterialsPriceModalOpen] = useState(false);
  const [additionalValidationFields, setAdditionalValidationFields] = useState<Field[]>([]);
  const [removedMaterialFieldNames, setRemovedMaterialFieldNames] = useState<Set<string>>(
    () => new Set(),
  );

  const specialMaterialsPriceTableArea = sections
    .find((section) => section.name === "specialMaterialsPriceMaintenance")
    ?.areas.find((area) => area.name === "specialMaterialsPriceTable");
  const specialMaterialsPriceSaveAction = "specialMaterialsPriceSave";

  const specialMaterialsEditRows = useMemo(
    () =>
      createSpecialMaterialEditRows(
        specialMaterialsPriceTableArea?.fields ?? [],
        specialMaterialsList,
      ),
    [specialMaterialsPriceTableArea, specialMaterialsList],
  );
  const specialMaterialsEditFieldNames = useMemo(
    () => new Set(specialMaterialsPriceTableArea?.fields.map((field) => field.name) ?? []),
    [specialMaterialsPriceTableArea],
  );
  const validationFields = useMemo(
    () => [
      ...(allFields ?? []).filter((field) => !specialMaterialsEditFieldNames.has(field.name)),
      ...specialMaterialsEditRows.flatMap((row) =>
        row.fields.filter((field) => !removedMaterialFieldNames.has(field.name)),
      ),
      ...additionalValidationFields,
    ],
    [
      allFields,
      specialMaterialsEditFieldNames,
      specialMaterialsEditRows,
      additionalValidationFields,
      removedMaterialFieldNames,
    ],
  );
  const validationMandatoryFields = useMemo(
    () => ({
      ...mandatoryFields,
      [specialMaterialsPriceSaveAction]: {
        fieldList:
          specialMaterialsPriceTableArea?.fields
            .filter((field) => field.isRequired)
            .map((field) => field.fieldMapping?.originalName ?? field.name) ?? [],
      },
    }),
    [mandatoryFields, specialMaterialsPriceTableArea],
  );

  const { validate, validateByAction, startValidation, stopValidation, setCurrentAction } =
    useFormValidation({
      allFields: validationFields,
      mandatoryFieldsMap: validationMandatoryFields,
    });
  const handleActionWithValidation = useActionWithValidation({
    allFields: validationFields,
    validateByAction,
    startValidation,
    stopValidation,
    setCurrentAction,
  });

  const specialMaterialsActionCallbacks = useMemo(
    () => ({
      adjustSpecialMaterialsPrice: () => setIsSpecialMaterialsPriceModalOpen(true),
      onSpecialMaterialsCountryChange: (country: unknown) => {
        setSelectedCountry(country as string);
      },
    }),
    [],
  );
  const genericFormContextValue = useMemo(
    () => ({
      allFields: validationFields,
      setAllFields: (action: React.SetStateAction<Field[]>) => {
        setAllFields((previous) => {
          if (typeof action === "function") {
            return action(previous || []);
          }
          return action;
        });
      },
      mandatoryFields,
      setMandatoryFields: () => {},
      actionCallbacks: specialMaterialsActionCallbacks,
    }),
    [validationFields, setAllFields, mandatoryFields, specialMaterialsActionCallbacks],
  );

  const handleCloseSpecialMaterialsPriceModal = () => {
    setIsSpecialMaterialsPriceModalOpen(false);
    setAdditionalValidationFields([]);
    setRemovedMaterialFieldNames(new Set());
  };

  const handleAddFields = (fields: Field[]) => {
    setAdditionalValidationFields((currentFields) => [...currentFields, ...fields]);
  };

  const handleRemoveFields = (fields: Field[]) => {
    const removedNames = new Set(fields.map((field) => field.name));
    setRemovedMaterialFieldNames((currentNames) => new Set([...currentNames, ...removedNames]));
    setAdditionalValidationFields((currentFields) =>
      currentFields.filter((field) => !removedNames.has(field.name)),
    );
  };

  const isEmptyForm = !!formConfig && formConfig.sections.length === 0;

  if (!formConfig || (!isInitialized && !isEmptyForm)) {
    return (
      <div className="loading-container">
        <ActivityIndicator size="large" />
      </div>
    );
  }

  return (
    <GenericFormContext.Provider value={genericFormContextValue}>
      <Formik
        initialValues={initialFormValues}
        onSubmit={() => {}}
        enableReinitialize
        validateOnBlur={false}
        validateOnChange
        validate={validate}
      >
        {() => (
          <Form>
            {sections.map((section) =>
              section.name === "specialMaterialsPriceMaintenance" &&
              !shouldShowPriceMaintenance ? null : (
                <GenericSection key={section.name} section={section} />
              ),
            )}
            {isSpecialMaterialsNotAllowed && (
              <div className="special-materials-configuration__notification">
                <Notification
                  data-testid="special-materials-not-allowed"
                  variant="banner"
                  open
                  type="warning"
                  icon="alert-warning"
                >
                  {t("specialMaterialsNotAllowed")}
                </Notification>
              </div>
            )}
            {specialMaterialsPriceTableArea && (
              <SpecialMaterialsPriceModal
                isOpen={isSpecialMaterialsPriceModalOpen}
                onClose={handleCloseSpecialMaterialsPriceModal}
                country={countryCode}
                editRows={specialMaterialsEditRows}
                fieldTemplates={specialMaterialsPriceTableArea.fields}
                onAddFields={handleAddFields}
                onRemoveFields={handleRemoveFields}
                saveActionName={specialMaterialsPriceSaveAction}
                handleActionWithValidation={handleActionWithValidation}
              />
            )}
          </Form>
        )}
      </Formik>
    </GenericFormContext.Provider>
  );
}

export default SpecialMaterialsConfiguration;
