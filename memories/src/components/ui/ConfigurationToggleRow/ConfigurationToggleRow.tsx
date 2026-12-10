import { Icon } from "@bosch/react-frok";
import type Field from "@/components/generics/Field/GenericField.types";
import GenericField from "@/components/generics/Field/GenericField";
import "./ConfigurationToggleRow.scss";

interface ConfigurationToggleRowProps {
  iconName: string;
  title: string;
  description: string;
  toggleField?: Field;
  isToggleDisabled?: boolean;
}

function ConfigurationToggleRow({
  iconName,
  title,
  description,
  toggleField,
  isToggleDisabled,
}: Readonly<ConfigurationToggleRowProps>) {
  return (
    <div className="configuration-toggle-row">
      <Icon iconName={iconName} className="configuration-toggle-row-icon" />
      <div>
        <p className="configuration-toggle-row-title">{title}</p>
        <p className="configuration-toggle-row-description">{description}</p>
      </div>
      {toggleField && (
        <div className="configuration-toggle-row-field">
          <GenericField
            field={{
              ...toggleField,
              isDisabled: isToggleDisabled ?? toggleField.isDisabled,
            }}
          />
        </div>
      )}
    </div>
  );
}

export default ConfigurationToggleRow;
