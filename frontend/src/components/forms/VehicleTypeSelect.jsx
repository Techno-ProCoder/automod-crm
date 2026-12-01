import React from "react";
import { VEHICLE_TYPE_OPTIONS } from "../../utils/vehicleTypes";

/**
 * @param {{ value: string, onChange: (value: string) => void, required?: boolean, style?: object, selectStyle?: object, labelStyle?: object, id?: string }} props
 */
export default function VehicleTypeSelect({
  value,
  onChange,
  required = false,
  style,
  selectStyle,
  labelStyle,
  id = "vehicle-type",
}) {
  return (
    <div style={style}>
      <label
        htmlFor={id}
        style={{
          display: "block",
          fontSize: "12px",
          fontWeight: 500,
          marginBottom: "4px",
          color: "#344054",
          ...labelStyle,
        }}
      >
        Vehicle Type{required ? " *" : ""}
      </label>
      <select
        id={id}
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        style={{
          width: "100%",
          padding: "8px 12px",
          border: "1px solid #D0D5DD",
          borderRadius: "6px",
          fontSize: "13px",
          backgroundColor: "#FFFFFF",
          boxSizing: "border-box",
          ...selectStyle,
        }}
      >
        <option value="">Select vehicle type</option>
        {VEHICLE_TYPE_OPTIONS.map((type) => (
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </select>
    </div>
  );
}
