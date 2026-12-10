import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  GenericFormContext,
  type GenericFormContextType,
} from "../../../../components/generics/Form/GenericForm.context";
import { Form, Formik, FormikErrors } from "formik";
import { useQueryClient, useMutation, useQuery } from "@tanstack/react-query";
import GenericForm from "../../../../components/generics/Form/GenericForm.types";
import { HeaderUserData } from "../../../../api/services/header/action";
import { useFormInitialization } from "../../../../hooks/useFormInitialization";
import { useFormValidation } from "../../../../components/generics/Form/useFormValidation";
import GenericSection from "../../../../components/generics/Section/GenericSection";
import GenericAction from "../../../../components/generics/Action/GenericAction";
import Field from "../../../../components/generics/Field/GenericField.types";
import { ActivityIndicator } from "@bosch/react-frok";
import { scrollToFirstError, scrollToTop } from "../../../../utils/scrollToError";
import { getVisibleFieldsWithErrors } from "../../../../components/generics/Form/formValidation";
import { getAllFieldsFromSection } from "../../../../components/generics/utils";
import { useBreadcrumbs } from "../../../../hooks/useBreadcrumbs";
import { useTranslation } from "react-i18next";
import { useAnalytics, toFailureReason, AnalyticsEventName, SaveType } from "@/analytics";
import { SetErrorsType, SetFieldValueType, SetTouchedType } from "./AddAsc.types";
import { createASC, getDraftAscById } from "../../../../api/services/serviceCenters/action";
import { getLaborCostConfig } from "../../../../api/services/laborCost/laborCost";
import { MessagesContext } from "../../../../contexts/messagescontext";
import { useActionWithValidation } from "../../../../hooks/useActionWithValidation";
import { mapAccountRolesToAPIFormat } from "../../Employees/EmployeeOverview/EmployeeOverview.utils";
import { useNavigate, useParams } from "react-router";
import {
  CountryConfig,
  ReimbursementConfiguration,
} from "../../../../api/services/countryConfiguration/countryConfiguration";
import { DEFAULT_STALE_TIME_MS } from "../../../../utils/queryConstants";
import {
  DraftServiceCenter,
  RepairCosts,
  Ranges as ServiceCenterRanges,
} from "../../../../api/services/serviceCenters/serviceCenters.types";
import {
  updateLaborRepairSections,
  updateLaborExchangeSections,
  updateFreightSections,
  updatePackagingSections,
  mapLaborCostDetailsToApiPayload,
  mapExchangeLaborCostTableDataFromFormValues,
  LABOR_RULE_DEFAULTS,
  FREIGHT_RULE_DEFAULT,
  PACKAGING_RULE_DEFAULT,
  shouldShowAddLaborRuleButton,
  shouldShowSpecialMaterialsConfiguration,
  LABOR_EXCHANGE_UPDATE_TARGET,
  LABOR_REPAIR_LEVEL_TO_RULE,
} from "../ASC.utils";
import ExchangeLaborCostModal from "components/ui/ExchangeLaborCostModal/ExchangeLaborCostModal";
import { showLaborRulesTable } from "../AscLaborRulesExchangeArea/AscLaborRulesExchangeArea.utils";
import type { LaborExchangeRow } from "../AscLaborRulesExchangeArea/AscLaborRulesExchangeArea.utils";
import type {
  LaborCostConfigurationResponse,
  Ranges,
} from "../../../../api/services/laborCost/laborCost";
import { AscIdProvider } from "../AscId.context";
import RepairLaborCostMatrixModal from "@/components/ui/RepairLaborCostMatrixModal/RepairLaborCostMatrixModal";
import { showLaborRulesMatrix } from "../AscLaborRulesRepairArea/AscLaborRulesRepairArea.utils";
import {
  isFreightPackagingAllowed,
  mapCostDetailsToPayload,
  shouldShowFreightPackagingConfiguration,
} from "../FreightPackagingConfigurationArea/FreightPackagingFields.utils";

const getAscSaveType = (isDraft: boolean): SaveType =>
  isDraft ? SaveType.DRAFT : SaveType.CREATED;

function AddASC() {
  const { t } = useTranslation("translation", { keyPrefix: "app" });
  const analytics = useAnalytics();
  const { setMessages } = useContext(MessagesContext);
  const navigate = useNavigate();
  const { ascId } = useParams<{ ascId: string }>();

  useBreadcrumbs([
    { label: t("ascProfiles"), href: "/asc-profiles" },
    { label: ascId ? t("editASC") : t("addASC"), href: ascId ? `/asc-edit/${ascId}` : "/asc-add" },
  ]);

  const autocompleteValidationRef = useRef<Record<string, boolean>>({});
  const isSubmittingAsc = useRef(false);

  const queryClient = useQueryClient();
  const user = queryClient.getQueryData<HeaderUserData>(["user"]);
  const countryConfiguration = queryClient.getQueryData<CountryConfig>([
    "countryConfiguration",
    user?.countryCode,
  ]);

  const { data: laborCostConfigResponse, isLoading } = useQuery<LaborCostConfigurationResponse>({
    queryKey: ["laborCostConfig", user?.countryCode],
    queryFn: () => getLaborCostConfig(user?.countryCode || ""),
    refetchOnWindowFocus: false,
    staleTime: DEFAULT_STALE_TIME_MS,
    refetchOnMount: false,
    enabled: Boolean(user?.countryCode),
  });
  const laborCostConfig = laborCostConfigResponse?.laborCostMethod;

  const uiConfigurationForms = queryClient.getQueryData<{ forms: GenericForm[] }>([
    "UIConfiguration",
    user?.countryCode,
  ]);
  const addASCForm = uiConfigurationForms?.forms.find((form) => form.name === "AddASC") || null;
  const isSpecialMaterialsSectionVisible = shouldShowSpecialMaterialsConfiguration(
    countryConfiguration?.diagnosticsConfiguration?.addSpecialMaterialsAllowed,
  );
  const addASCFormWithVisibleCountrySections = useMemo(() => {
    const showFreightPackaging = shouldShowFreightPackagingConfiguration(countryConfiguration);

    if (!addASCForm || (showFreightPackaging && isSpecialMaterialsSectionVisible)) {
      return addASCForm;
    }

    return {
      ...addASCForm,
      sections: addASCForm.sections.filter(
        (section) =>
          (section.name !== "freightAndPackagingConfiguration" || showFreightPackaging) &&
          (section.name !== "specialMaterialsConfiguration" || isSpecialMaterialsSectionVisible),
      ),
    };
  }, [addASCForm, countryConfiguration, isSpecialMaterialsSectionVisible]);

  const [openedSections, setOpenedSections] = useState<Record<string, boolean>>(() => {
    const state = addASCForm?.sections.reduce<Record<string, boolean>>((acc, section) => {
      if (section.name === "generalInfo") {
        acc[section.name] = true;
        return acc;
      }

      acc[section.name] = false;
      return acc;
    }, {});
    return state || {};
  });

  const [selectedLaborRules, setSelectedLaborRules] = useState<{
    repair: string | null;
    exchange: string | null;
  }>({
    repair: LABOR_RULE_DEFAULTS.repair,
    exchange: LABOR_RULE_DEFAULTS.exchange,
  });
  const [selectedFreightRule, setSelectedFreightRule] = useState(FREIGHT_RULE_DEFAULT);
  const [selectedPackagingRule, setSelectedPackagingRule] = useState(PACKAGING_RULE_DEFAULT);

  const { data: asc } = useQuery({
    queryKey: ["ASC", ascId],
    queryFn: () => getDraftAscById(ascId || ""),
    refetchOnWindowFocus: false,
    staleTime: DEFAULT_STALE_TIME_MS,
    refetchOnMount: false,
    enabled: !!ascId,
  });

  const [isExchangeLaborCostModalOpen, setIsExchangeLaborCostModalOpen] = useState(false);
  const [exchangeLaborCostTableDataByRule, setExchangeLaborCostTableDataByRule] = useState<
    Record<string, LaborExchangeRow[]>
  >({});
  const [isRepairLaborCostModalOpen, setIsRepairLaborCostModalOpen] = useState(false);
  const [repairLaborCostMatrixDataByRule, setRepairLaborCostMatrixDataByRule] = useState<
    Record<string, RepairCosts>
  >({});

  const currentExchangeLaborRule = selectedLaborRules.exchange ?? LABOR_RULE_DEFAULTS.exchange;
  const currentRepairLaborRule = selectedLaborRules.repair ?? LABOR_RULE_DEFAULTS.repair;

  const repairLaborCostMatrixData = useMemo(() => {
    if (!laborCostConfig || !currentRepairLaborRule) {
      return null;
    }
    const laborRepairConfigSource =
      (asc ?? undefined)
        ? asc?.serviceCenter.laborCostMethod?.repairCosts
        : laborCostConfig?.repairCostConfiguration.repairCosts;

    return (
      repairLaborCostMatrixDataByRule[currentRepairLaborRule] ??
      showLaborRulesMatrix(laborRepairConfigSource, currentRepairLaborRule)
    );
  }, [laborCostConfig, currentRepairLaborRule, repairLaborCostMatrixDataByRule, asc]);

  const exchangeLaborCostTableData = useMemo(() => {
    if (!laborCostConfig || !currentExchangeLaborRule) {
      return [];
    }
    const laborExchangeConfigSource =
      (asc ?? undefined) ? asc?.serviceCenter.laborCostMethod : laborCostConfig;

    return (
      exchangeLaborCostTableDataByRule[currentExchangeLaborRule] ??
      showLaborRulesTable(laborExchangeConfigSource, currentExchangeLaborRule)
    );
  }, [laborCostConfig, currentExchangeLaborRule, exchangeLaborCostTableDataByRule, asc]);

  const laborConfigSource =
    (asc ?? undefined)
      ? asc?.serviceCenter.laborCostMethod?.repairCosts
      : laborCostConfig?.repairCostConfiguration.repairCosts;

  const {
    sections,
    setSections,
    initialFormValues,
    allFields,
    setAllFields,
    mandatoryFields,
    isInitialized,
    reset,
    setInitialFormValues,
  } = useFormInitialization(addASCFormWithVisibleCountrySections);

  const { validate, validateByAction, startValidation, stopValidation, setCurrentAction } =
    useFormValidation({
      allFields,
      mandatoryFieldsMap: mandatoryFields,
      autocompleteValidationRef,
    });

  const normalizeValidationValues = useCallback((values: Record<string, unknown>) => {
    return {
      ...values,
      accountRoles:
        Array.isArray(values.accountRoles) && values.accountRoles.length === 0
          ? null
          : values.accountRoles,
    };
  }, []);

  const allMandatoryFieldsFilled = useCallback(
    (actionName: string, values: Record<string, unknown>) => {
      const errors = validateByAction(actionName, values);
      const fields = allFields || [];
      const visibleErrors = getVisibleFieldsWithErrors(fields, errors, values);
      const listOfErrors = Object.keys(errors);
      return { errors, visibleErrors, listOfErrors, hasErrors: visibleErrors.length > 0 };
    },
    [allFields, validateByAction],
  );

  const openSectionsWithValidationErrors = useCallback(
    (errorFieldNames: string[]) => {
      if (!errorFieldNames.length) return;

      setOpenedSections((prev) => {
        const next = { ...prev };

        for (const section of sections) {
          const sectionFieldNames = new Set(
            getAllFieldsFromSection(section).map((field) => field.name),
          );

          if (errorFieldNames.some((fieldName) => sectionFieldNames.has(fieldName))) {
            next[section.name] = true;
          }
        }

        return next;
      });
    },
    [sections],
  );

  const handleAction = useCallback(
    async (
      actionName: string,
      formikProps: {
        values: Record<string, unknown>;
        setErrors: SetErrorsType;
        setTouched: SetTouchedType;
      },
      onSuccess?: () => void | Promise<void>,
      keepValidationActive = false,
    ) => {
      if (!allFields) return;

      const normalizedValues = normalizeValidationValues(formikProps.values);
      setCurrentAction(actionName);
      startValidation(actionName);
      const { errors, visibleErrors, listOfErrors, hasErrors } = allMandatoryFieldsFilled(
        actionName,
        normalizedValues,
      );

      if (hasErrors) {
        openSectionsWithValidationErrors(visibleErrors);
        formikProps.setErrors(errors);
        const touchedFields = listOfErrors.reduce(
          (acc, key) => {
            acc[key] = true;
            return acc;
          },
          {} as Record<string, boolean>,
        );
        await formikProps.setTouched(touchedFields);
        scrollToFirstError(visibleErrors);
        return;
      }

      if (!keepValidationActive) {
        stopValidation();
      }

      if (onSuccess) {
        await onSuccess();
      }
    },
    [
      allFields,
      startValidation,
      stopValidation,
      setCurrentAction,
      allMandatoryFieldsFilled,
      normalizeValidationValues,
      openSectionsWithValidationErrors,
    ],
  );

  const onCancelForm = useCallback(
    (
      _formValues?: Record<string, unknown>,
      helpers?: { setFieldValue: (field: string, value: unknown) => void },
    ) => {
      reset();
      if (helpers) {
        for (const key of Object.keys(initialFormValues)) {
          helpers.setFieldValue(key, initialFormValues[key]);
        }
      }
    },
    [reset, initialFormValues],
  );

  const mapValuesToFormFields = useCallback((asc: DraftServiceCenter): Record<string, unknown> => {
    const { serviceCenter, firstUser } = asc;
    const formFieldValues: Record<string, unknown> = {
      ascId: serviceCenter.ascId,
      name: serviceCenter.name,
      email: serviceCenter.email,
      phoneNumber: serviceCenter.phoneNumber,
      gst: serviceCenter.gst,
      companyVATNumber: serviceCenter.companyVATNumber,
      isActive: serviceCenter.isActive,
      street: serviceCenter.address.street,
      city: serviceCenter.address.city,
      state: serviceCenter.address.stateProvinceRegion,
      postalCode: serviceCenter.address.postalCode,
      countryCode: serviceCenter.address.countryCode,
      neighborhood: serviceCenter.address.neighborhood,
      district: serviceCenter.address.district,
      addressLineTwo: serviceCenter.address.additionalDetails,
      logo: serviceCenter?.logo?.logoId
        ? [
            {
              attachmentId: serviceCenter.logo?.logoId,
              name: serviceCenter.logo?.name,
              type: serviceCenter.logo?.type,
            },
          ]
        : [],
      houseNumber: serviceCenter.address.houseNumber,
      pkPriceChargeable: serviceCenter.pkPriceChargeable ?? 0,
      laPriceChargeable: serviceCenter.laPriceChargeable ?? 0,
      frPriceChargeable: serviceCenter.frPriceChargeable ?? 0,
      biqicName: serviceCenter.biqicName,
      customerCode: serviceCenter.customerCode,
      serviceCenterType: serviceCenter.serviceCenterType,
      laPrice: serviceCenter.laPrice,
      frPrice: serviceCenter.frPrice,
      pkPrice: serviceCenter.pkPrice,
      sparePartsDiscount: serviceCenter.sparePartsDiscount,
      accessoriesDiscount: serviceCenter.accessoriesDiscount,
      sparePartsIncentive: serviceCenter.sparePartsIncentive,
      accessoriesIncentive: serviceCenter.accessoriesIncentive,
      packagingCost: serviceCenter.packagingCost,
      defaultCountry: serviceCenter.defaultCountry,
      zone: serviceCenter.zone,
      preferredSelectedCountry: serviceCenter.preferredSelectedCountry,
      accountRoles: firstUser?.accountRoles?.map((role) => role.id) || [],
      firstName: firstUser?.firstName || "",
      lastName: firstUser?.lastName || "",
      userPhoneNumber: firstUser?.phoneNumber || "",
      userEmail: firstUser?.email || "",
      employeeCode: firstUser?.employeeCode || "",
      reimbursementPeriodType: serviceCenter.reimbursementPeriodType || "WEEKLY",
      reimbursementCreateOn: serviceCenter.reimbursementCreateOn || "1",
      toggleSpecialMaterials: serviceCenter.isSpecialMaterialsAllowed ?? false,
    };
    asc.serviceCenter?.reimbursementConfig?.forEach((config) => {
      const repairName = `reimbursementMethod_${config.category}_repair`;
      const exchangeName = `reimbursementMethod_${config.category}_exchange`;
      formFieldValues[repairName] = config.reimbursementMethods.REPAIR || "";
      formFieldValues[exchangeName] = config.reimbursementMethods.EXCHANGE || "";
    });

    return formFieldValues;
  }, []);

  useEffect(() => {
    if (asc && isInitialized) {
      const mappedValues = mapValuesToFormFields(asc);
      setInitialFormValues((prev) => ({
        ...prev,
        ...mappedValues,
      }));
    }

    if (!ascId && isInitialized && countryConfiguration?.reimbursementConfig?.length) {
      const defaultReimbursementValues: Record<string, unknown> = {};
      countryConfiguration?.reimbursementConfig?.forEach((config) => {
        const repairName = `reimbursementMethod_${config.category}_repair`;
        const exchangeName = `reimbursementMethod_${config.category}_exchange`;
        defaultReimbursementValues[repairName] = config.reimbursementMethods.REPAIR || "";
        defaultReimbursementValues[exchangeName] = config.reimbursementMethods.EXCHANGE || "";
      });
      const reimbursementCreateOn = countryConfiguration?.reimbursementCreateOn || "1";
      const reimbursementPeriodType = countryConfiguration?.reimbursementPeriodType || "WEEKLY";

      setInitialFormValues((prev) => ({
        ...prev,
        ...defaultReimbursementValues,
        reimbursementCreateOn,
        reimbursementPeriodType,
      }));
    }
  }, [
    asc,
    isInitialized,
    setInitialFormValues,
    mapValuesToFormFields,
    ascId,
    countryConfiguration?.reimbursementConfig,
    countryConfiguration?.reimbursementCreateOn,
    countryConfiguration?.reimbursementPeriodType,
  ]);

  const { mutate } = useMutation({
    mutationFn: (data: any) => {
      return createASC(data.payload, data.isDraft);
    },
    onSuccess: (_response, variables) => {
      analytics.trackAscSaved({ saveType: getAscSaveType(variables.isDraft) });
      setMessages([{ type: "success", duration: 5000, text: t("ASCCreatedSuccessfully") }]);
      queryClient.invalidateQueries({ queryKey: ["ascProfiles"] });
      if (ascId) {
        queryClient.invalidateQueries({ queryKey: ["ASC", ascId] });
      }
      navigate("/asc-profiles");
      scrollToTop();
    },
    onError: (error: any, variables) => {
      analytics.trackActionFailed({
        failedAction: AnalyticsEventName.ASC_SAVED,
        failureReason: toFailureReason(error),
        saveType: getAscSaveType(variables.isDraft),
      });
      queryClient.invalidateQueries({ queryKey: ["ascProfiles"] });
      if (error?.response?.data?.detail === "userCreationFailed") {
        setMessages([{ type: "warning", text: t("ascDraftCreatedWithoutUser") }]);
        navigate("/asc-profiles");
        scrollToTop();
        return;
      }
      setMessages([{ type: "error", duration: 5000, text: t("failedToCreateAsc") }]);
      scrollToTop();
    },
  });

  const handleActionWithValidation = useActionWithValidation({
    allFields,
    validateByAction,
    startValidation,
    stopValidation,
    setCurrentAction,
  });

  const mapReimbursementFormValuesToApiPayload = useCallback(
    (
      formValues: Record<string, unknown>,
      reimbursementConfig: CountryConfig["reimbursementConfig"],
    ): ReimbursementConfiguration[] => {
      const reimbursementPayload: ReimbursementConfiguration[] = [];
      reimbursementConfig.forEach((config) => {
        const repairName = `reimbursementMethod_${config.category}_repair`;
        const exchangeName = `reimbursementMethod_${config.category}_exchange`;
        reimbursementPayload.push({
          category: config.category,
          reimbursementMethods: {
            REPAIR: (formValues[repairName] as string) || "",
            EXCHANGE: (formValues[exchangeName] as string) || "",
          },
        });
      });
      return reimbursementPayload;
    },
    [],
  );

  const mapFirstUserToApiPayload = useCallback(
    (formValues: Record<string, any>): Record<string, unknown> | null => {
      const { firstName, lastName, userEmail, userPhoneNumber, accountRoles, employeeCode } =
        formValues;

      if (
        !firstName &&
        !lastName &&
        !userEmail &&
        !userPhoneNumber &&
        !accountRoles?.length &&
        !employeeCode
      ) {
        return null;
      }

      return {
        firstName: firstName,
        lastName: lastName,
        email: userEmail,
        phoneNumber: userPhoneNumber,
        accountRoles: mapAccountRolesToAPIFormat(accountRoles as string[]),
        employeeCode: employeeCode,
        language: user?.language || "en",
        locale: user?.locale || "en-US",
      };
    },
    [user?.language, user?.locale],
  );

  const mapFormValuesToApiPayload = useCallback(
    (formValues: Record<string, any>): Record<string, unknown> => {
      const draftExchangeLaborCostTableDataByRule: Record<string, LaborExchangeRow[]> = {};
      if (asc?.serviceCenter.laborCostMethod) {
        LABOR_EXCHANGE_UPDATE_TARGET.actionNames.forEach((rule) => {
          draftExchangeLaborCostTableDataByRule[rule] = showLaborRulesTable(
            asc.serviceCenter.laborCostMethod,
            rule,
          );
        });
      }

      const draftRepairLaborCostMatrixDataByRule = (
        asc?.serviceCenter.laborCostMethod?.repairCosts ?? []
      ).reduce(
        (overrides, repairCost) => {
          const rule = LABOR_REPAIR_LEVEL_TO_RULE[repairCost.level];
          if (rule) {
            overrides[rule] = repairCost;
          }
          return overrides;
        },
        {} as Record<string, RepairCosts>,
      );

      const exchangeLaborCostTableDataByRuleWithCurrentValues = currentExchangeLaborRule
        ? {
            ...draftExchangeLaborCostTableDataByRule,
            ...exchangeLaborCostTableDataByRule,
            [currentExchangeLaborRule]: mapExchangeLaborCostTableDataFromFormValues(
              exchangeLaborCostTableData,
              formValues,
            ),
          }
        : {
            ...draftExchangeLaborCostTableDataByRule,
            ...exchangeLaborCostTableDataByRule,
          };

      const apiValues: Record<string, any> = {
        serviceCenter: {
          name: formValues.name,
          gst: formValues.gst,
          email: formValues.email,
          phoneNumber: formValues.phoneNumber,
          companyVATNumber: formValues.companyVATNumber,
          logo: {
            logoId: formValues.logo[0]?.attachmentId,
            name: formValues.logo[0]?.name,
            type: formValues.logo[0]?.type,
          },
          isActive: formValues.isActive,
          address: {
            houseNumber: formValues.houseNumber,
            street: formValues.street,
            city: formValues.city,
            stateProvinceRegion: formValues.state,
            postalCode: formValues.postalCode,
            countryCode: formValues.countryCode,
            neighborhood: formValues.neighborhood,
            district: formValues.district,
            additionalDetails: formValues.addressLineTwo,
          },
          laPriceChargeable: null,
          frPriceChargeable: null,
          pkPriceChargeable: null,
          biqicName: formValues.biqicName,
          customerCode: formValues.customerCode,
          serviceCenterType: formValues.serviceCenterType,
          laPrice: 0,
          frPrice: 0,
          pkPrice: 0,
          defaultCountry: user?.countryCode,
          preferredSelectedCountry: formValues.preferredSelectedCountry,
          zone: formValues.zone || null,
          reimbursementConfig: mapReimbursementFormValuesToApiPayload(
            formValues,
            countryConfiguration?.reimbursementConfig || [],
          ),
          laborCostMethod: mapLaborCostDetailsToApiPayload(
            laborCostConfig,
            formValues,
            exchangeLaborCostTableDataByRuleWithCurrentValues,
            {
              ...draftRepairLaborCostMatrixDataByRule,
              ...repairLaborCostMatrixDataByRule,
            },
          ),
          freightCostDetails: mapCostDetailsToPayload(
            asc?.serviceCenter.freightCostDetails ?? laborCostConfigResponse?.freightCostDetails,
            formValues,
            "Freight",
          ),
          packagingCostDetails: mapCostDetailsToPayload(
            asc?.serviceCenter.packagingCostDetails ??
              laborCostConfigResponse?.packagingCostDetails,
            formValues,
            "Packaging",
          ),
          currency: countryConfiguration?.currency,
          currencySymbol: countryConfiguration?.currencySymbol,
          reimbursementType: "DIRECT_SHIPMENT",
          reimbursementPeriodType: formValues.reimbursementPeriodType,
          reimbursementCreateOn: formValues.reimbursementCreateOn,
          sparePartsDiscount: +formValues.sparePartsDiscount!,
          accessoriesDiscount: +formValues.accessoriesDiscount!,
          sparePartsIncentive: +formValues.sparePartsIncentive!,
          accessoriesIncentive: +formValues.accessoriesIncentive!,
          packagingCost: +formValues.packagingCost!,
          isSpecialMaterialsAllowed: formValues.toggleSpecialMaterials ?? false,
        },
        firstUser: mapFirstUserToApiPayload(formValues),
      };
      if (ascId) {
        apiValues.serviceCenter.ascId = ascId;
      }
      if (asc?.firstUser?.userId) {
        apiValues.firstUser.userId = asc.firstUser.userId;
      }
      if (apiValues.serviceCenter.reimbursementPeriodType === "CUSTOM") {
        apiValues.serviceCenter.reimbursementCreateOn = null;
      }
      return apiValues;
    },
    [
      countryConfiguration?.currency,
      countryConfiguration?.currencySymbol,
      ascId,
      asc,
      laborCostConfig,
      mapReimbursementFormValuesToApiPayload,
      countryConfiguration?.reimbursementConfig,
      mapFirstUserToApiPayload,
      user?.countryCode,
      exchangeLaborCostTableData,
      exchangeLaborCostTableDataByRule,
      currentExchangeLaborRule,
      repairLaborCostMatrixDataByRule,
      laborCostConfigResponse?.freightCostDetails,
      laborCostConfigResponse?.packagingCostDetails,
    ],
  );

  const onSaveDraft = useCallback(
    (
      formValues: Record<string, unknown>,
      { setErrors, setTouched }: { setErrors: any; setTouched: any },
    ) => {
      const payload = mapFormValuesToApiPayload(formValues);

      handleActionWithValidation("save", formValues, { setErrors, setTouched }, () => {
        mutate({ payload, isDraft: true });
      });
    },
    [mapFormValuesToApiPayload, handleActionWithValidation, mutate],
  );

  const onSubmit = useCallback(
    (formValues: Record<string, unknown>) => {
      const payload = mapFormValuesToApiPayload(formValues);

      mutate({ payload, isDraft: false });
      isSubmittingAsc.current = true;
    },
    [mapFormValuesToApiPayload, mutate],
  );

  const handleGenericAction = useCallback(
    (
      actionName: string,
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: SetErrorsType;
        setTouched: SetTouchedType;
        setFieldValue: SetFieldValueType;
      },
    ) => {
      const actionMap: Record<string, () => void> = {
        onSubmit: () => {
          void handleAction(
            "submit",
            { values: formValues, setErrors: helpers.setErrors, setTouched: helpers.setTouched },
            () => {
              onSubmit(formValues);
            },
          );
        },
        onCancel: onCancelForm,
        saveDraft: () =>
          onSaveDraft(formValues, { setErrors: helpers.setErrors, setTouched: helpers.setTouched }),
      };
      const action = actionMap[actionName];
      if (action) {
        action();
      }
    },
    [onCancelForm, handleAction, onSaveDraft, onSubmit],
  );

  const onNextSectionPricing = useCallback(
    (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: SetErrorsType;
        setTouched: SetTouchedType;
      },
    ) => {
      void handleAction(
        "nextSectionPricing",
        { values: formValues, setErrors: helpers.setErrors, setTouched: helpers.setTouched },
        () => {
          setOpenedSections((prev) => ({
            ...prev,
            pricing: true,
            generalInfo: false,
          }));
          setCurrentAction("next");
          startValidation("next");
        },
      );
    },
    [handleAction, setCurrentAction, startValidation],
  );

  const onNextSectionConfiguration = useCallback(
    (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: FormikErrors<Record<string, unknown>>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, string>>;
      },
    ) => {
      void handleAction(
        "generalinfonext",
        { values: formValues, setErrors: helpers.setErrors, setTouched: helpers.setTouched },
        () => {
          setOpenedSections((prev) => ({
            ...prev,
            boschInternalConfiguration: true,
            generalInfo: false,
          }));
          setCurrentAction("boschconfignext");
          startValidation("boschconfignext");
        },
      );
    },
    [handleAction, setCurrentAction, startValidation],
  );

  const onNextSectionLaborConfiguration = useCallback(
    (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: FormikErrors<Record<string, unknown>>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, string>>;
      },
    ) => {
      void handleAction(
        "nextSectionLaborConfiguration",
        { values: formValues, setErrors: helpers.setErrors, setTouched: helpers.setTouched },
        () => {
          setOpenedSections((prev) => ({
            ...prev,
            internalLaborConfiguration: false,
            freightAndPackagingConfiguration: true,
          }));
          setCurrentAction("nextSectionLaborConfiguration");
          startValidation("nextSectionLaborConfiguration");
        },
      );
    },
    [handleAction, setCurrentAction, startValidation],
  );

  const onNextSectionFreightAndPackagingConfiguration = useCallback(
    (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: FormikErrors<Record<string, unknown>>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, string>>;
      },
    ) => {
      void handleAction(
        "nextSectionFreightAndPackagingConfiguration",
        { values: formValues, setErrors: helpers.setErrors, setTouched: helpers.setTouched },
        () => {
          setOpenedSections((prev) => ({
            ...prev,
            freightAndPackagingConfiguration: false,
            ...(isSpecialMaterialsSectionVisible
              ? { specialMaterialsConfiguration: true }
              : { reimbursement: true }),
          }));
          setCurrentAction("nextSectionFreightAndPackagingConfiguration");
          startValidation("nextSectionFreightAndPackagingConfiguration");
        },
      );
    },
    [handleAction, isSpecialMaterialsSectionVisible, setCurrentAction, startValidation],
  );

  const onNextSectionSpecialMaterials = useCallback(
    (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: FormikErrors<Record<string, unknown>>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, string>>;
      },
    ) => {
      void handleAction(
        "nextSectionSpecialMaterials",
        { values: formValues, setErrors: helpers.setErrors, setTouched: helpers.setTouched },
        () => {
          setOpenedSections((prev) => ({
            ...prev,
            specialMaterialsConfiguration: false,
            reimbursement: true,
          }));
          setCurrentAction("nextSectionSpecialMaterials");
          startValidation("nextSectionSpecialMaterials");
        },
      );
    },
    [handleAction, setCurrentAction, startValidation],
  );

  const onNextSectionReimbursement = useCallback(
    (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: FormikErrors<Record<string, unknown>>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, string>>;
      },
    ) => {
      void handleAction(
        "boschconfignext",
        { values: formValues, setErrors: helpers.setErrors, setTouched: helpers.setTouched },
        () => {
          setOpenedSections((prev) => ({
            ...prev,
            internalLaborConfiguration: true,
            boschInternalConfiguration: false,
          }));
          setCurrentAction("next");
          startValidation("next");
        },
      );
    },
    [handleAction, setCurrentAction, startValidation],
  );

  const onNextSectionAddAdmin = useCallback(
    (
      formValues: Record<string, unknown>,
      helpers: {
        setErrors: (errors: FormikErrors<Record<string, unknown>>) => void;
        setTouched: (touched: Record<string, boolean>) => Promise<void | Record<string, string>>;
      },
    ) => {
      void handleAction(
        "nextSectionAddAdmin",
        { values: formValues, setErrors: helpers.setErrors, setTouched: helpers.setTouched },
        () => {
          setOpenedSections((prev) => ({
            ...prev,
            addAdmin: true,
            reimbursement: false,
          }));
        },
      );
    },
    [handleAction],
  );

  const updateLaborRule = useCallback(
    (rule: "repair" | "exchange", selectedActionName: string) => {
      setSelectedLaborRules((prev) => ({
        ...prev,
        [rule]: selectedActionName,
      }));
      setSections((prevSections) =>
        rule === "repair"
          ? updateLaborRepairSections(prevSections, selectedActionName)
          : updateLaborExchangeSections(prevSections, selectedActionName),
      );
    },
    [setSections],
  );

  const updateFreightRule = useCallback(
    (selectedActionName: string) => {
      setSelectedFreightRule(selectedActionName);
      setSections((prevSections) => updateFreightSections(prevSections, selectedActionName));
    },
    [setSections],
  );

  const updatePackagingRule = useCallback(
    (selectedActionName: string) => {
      setSelectedPackagingRule(selectedActionName);
      setSections((prevSections) => updatePackagingSections(prevSections, selectedActionName));
    },
    [setSections],
  );

  const laborRuleActionCallbacks = useMemo(
    () => ({
      addLaborExchangeRule: () => {
        if (!laborCostConfig || !currentExchangeLaborRule) {
          setIsExchangeLaborCostModalOpen(true);
          return;
        }

        setExchangeLaborCostTableDataByRule((prev) => {
          if (prev[currentExchangeLaborRule]) {
            return prev;
          }

          return {
            ...prev,
            [currentExchangeLaborRule]: showLaborRulesTable(
              laborCostConfig,
              currentExchangeLaborRule,
            ),
          };
        });
        setIsExchangeLaborCostModalOpen(true);
      },
      showAddLaborRule: () =>
        shouldShowAddLaborRuleButton(laborConfigSource, selectedLaborRules.repair),
      addLaborRepairRule: () => {
        if (!laborCostConfig) {
          setIsRepairLaborCostModalOpen(true);
          return;
        }
        setIsRepairLaborCostModalOpen(true);
      },
      switchLaborRepairRuleLevel1: () => updateLaborRule("repair", "level1Repair"),
      switchLaborRepairRuleLevel2: () => updateLaborRule("repair", "level2Repair"),
      switchLaborRepairRuleLevel3: () => updateLaborRule("repair", "level3Repair"),
      switchLaborExchangeRuleLevel1: () => updateLaborRule("exchange", "level1Exchange"),
      switchLaborExchangeRuleLevel2: () => updateLaborRule("exchange", "level2Exchange"),
      switchLaborExchangeRuleLevel3: () => updateLaborRule("exchange", "level3Exchange"),
      switchFreightRuleLevel1: () => updateFreightRule("level1Freight"),
      switchFreightRuleLevel2: () => updateFreightRule("level2Freight"),
      switchFreightRuleLevel3: () => updateFreightRule("level3Freight"),
      switchPackagingRuleLevel1: () => updatePackagingRule("level1Packaging"),
      switchPackagingRuleLevel2: () => updatePackagingRule("level2Packaging"),
      switchPackagingRuleLevel3: () => updatePackagingRule("level3Packaging"),
      showFreightPackagingLevelAction: () =>
        isFreightPackagingAllowed(countryConfiguration, "Freight"),
      showPackagingLevelAction: () => isFreightPackagingAllowed(countryConfiguration, "Packaging"),
    }),
    [
      laborConfigSource,
      laborCostConfig,
      currentExchangeLaborRule,
      selectedLaborRules.repair,
      updateLaborRule,
      updateFreightRule,
      updatePackagingRule,
      countryConfiguration,
    ],
  );

  const handleExchangeLaborCostSave = useCallback(
    (updatedTableData: LaborExchangeRow[]) => {
      if (!currentExchangeLaborRule) {
        return;
      }

      setExchangeLaborCostTableDataByRule((prev) => ({
        ...prev,
        [currentExchangeLaborRule]: updatedTableData,
      }));
    },
    [currentExchangeLaborRule],
  );

  const handleRepairLaborCostSave = useCallback(
    (updatedMatrixData: Ranges[] | ServiceCenterRanges[]) => {
      setRepairLaborCostMatrixDataByRule((prev) => {
        const existingRuleConfig =
          prev[currentRepairLaborRule] ||
          showLaborRulesMatrix(laborConfigSource, currentRepairLaborRule);

        if (!existingRuleConfig) {
          return prev;
        }

        return {
          ...prev,
          [currentRepairLaborRule]: {
            ...existingRuleConfig,
            method: "MATRIX",
            ranges: updatedMatrixData,
          },
        };
      });
    },
    [currentRepairLaborRule, laborConfigSource],
  );

  const genericFormContextValue = useMemo(
    () => ({
      allFields: allFields || [],
      setAllFields: (action: React.SetStateAction<Field[]>) => {
        setAllFields((prev) => {
          if (typeof action === "function") {
            return action(prev || []);
          }
          return action;
        });
      },
      mandatoryFields,
      setMandatoryFields: () => {},
      selectedLaborRepairRule: selectedLaborRules.repair,
      selectedLaborExchangeRule: selectedLaborRules.exchange,
      selectedLaborExchangeAction: selectedLaborRules.exchange,
      selectedFreightRule,
      selectedPackagingRule,
      exchangeLaborCostTableData,
      repairLaborCostMatrixData: repairLaborCostMatrixData ?? undefined,
      actionCallbacks: {
        onNextSectionPricing: onNextSectionPricing,
        onNextSectionConfiguration: onNextSectionConfiguration,
        onNextSectionLaborConfiguration: onNextSectionLaborConfiguration,
        onNextSectionFreightAndPackagingConfiguration:
          onNextSectionFreightAndPackagingConfiguration,
        onNextSectionSpecialMaterials: onNextSectionSpecialMaterials,
        onNextSectionReimbursement: onNextSectionReimbursement,
        onNextSectionAddAdmin: onNextSectionAddAdmin,
        saveDraft: (
          formValues: Record<string, unknown>,
          {
            setErrors,
            setTouched,
          }: {
            setErrors: any;
            setTouched: any;
          },
        ) => {
          onSaveDraft(formValues, { setErrors, setTouched });
        },
        ...laborRuleActionCallbacks,
      } as GenericFormContextType["actionCallbacks"],
      autocompleteValidation: autocompleteValidationRef,
    }),
    [
      allFields,
      setAllFields,
      mandatoryFields,
      onSaveDraft,
      onNextSectionPricing,
      onNextSectionConfiguration,
      onNextSectionReimbursement,
      onNextSectionAddAdmin,
      onNextSectionLaborConfiguration,
      onNextSectionFreightAndPackagingConfiguration,
      onNextSectionSpecialMaterials,
      laborRuleActionCallbacks,
      selectedLaborRules.repair,
      selectedLaborRules.exchange,
      selectedFreightRule,
      selectedPackagingRule,
      exchangeLaborCostTableData,
      repairLaborCostMatrixData,
    ],
  );

  const onHeaderClick = useCallback((sectionName: string) => {
    setOpenedSections((prev) => ({
      ...prev,
      [sectionName]: !prev[sectionName],
    }));
  }, []);

  if (!isInitialized || isLoading) {
    return (
      <div className="loading-container">
        <ActivityIndicator size="large" />
      </div>
    );
  }
  return (
    <div>
      <AscIdProvider value={ascId}>
        <GenericFormContext.Provider value={genericFormContextValue}>
          <Formik
            initialValues={initialFormValues}
            onSubmit={() => {}}
            enableReinitialize={true}
            validateOnBlur={false}
            validateOnChange={true}
            validateOnMount={false}
            validate={validate}
          >
            {({ values, setErrors, setTouched, setFieldValue }) => {
              return (
                <Form>
                  {sections.map((section) => (
                    <GenericSection
                      key={`${section.name}_${section.index}`}
                      section={section}
                      onHeaderClick={() => onHeaderClick(section.name)}
                      isCollapsed={openedSections[section.name] === false}
                    />
                  ))}

                  <ExchangeLaborCostModal
                    isOpen={isExchangeLaborCostModalOpen}
                    onClose={() => setIsExchangeLaborCostModalOpen(false)}
                    tableData={exchangeLaborCostTableData}
                    onSave={handleExchangeLaborCostSave}
                    currentExchangeLaborRule={currentExchangeLaborRule}
                    currentExchangeMethod={laborCostConfig}
                  />
                  <RepairLaborCostMatrixModal
                    isOpen={isRepairLaborCostModalOpen}
                    onClose={() => setIsRepairLaborCostModalOpen(false)}
                    onSave={handleRepairLaborCostSave}
                    matrixData={repairLaborCostMatrixData}
                  />

                  {addASCForm && (
                    <GenericAction
                      actions={addASCForm.actions || []}
                      onActionClick={(actionName) => {
                        if (isSubmittingAsc.current) return;

                        const wrappedSetTouched = async (touched: Record<string, boolean>) => {
                          await setTouched(touched);
                          return undefined as void | Record<string, string>;
                        };
                        if (actionName) {
                          handleGenericAction(actionName, values, {
                            setErrors,
                            setTouched: wrappedSetTouched,
                            setFieldValue: (field: string, value: unknown) => {
                              void setFieldValue(field, value);
                            },
                          });
                        }
                      }}
                    />
                  )}
                </Form>
              );
            }}
          </Formik>
        </GenericFormContext.Provider>
      </AscIdProvider>
    </div>
  );
}

export default AddASC;
