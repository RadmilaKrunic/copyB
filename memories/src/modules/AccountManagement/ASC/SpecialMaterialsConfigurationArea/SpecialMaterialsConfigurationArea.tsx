import Area from "@/components/generics/Area/GenericArea.types";
import ConfigurationToggleRow from "@/components/ui/ConfigurationToggleRow/ConfigurationToggleRow";
import { useTranslation } from "react-i18next";

function SpecialMaterialConfigurationArea({ area }: Readonly<{ area: Area }>) {
  const { t } = useTranslation("translation", { keyPrefix: "app" });

  const toggleSpecialMaterials = area.fields?.find((field) =>
    field.name.includes("toggleSpecialMaterials"),
  );

  return (
    <ConfigurationToggleRow
      title={t("toggleSpecialMaterialsTitle")}
      description={t("toggleSpecialMaterialsDescription")}
      iconName="components"
      toggleField={toggleSpecialMaterials}
    />
  );
}

export default SpecialMaterialConfigurationArea;
