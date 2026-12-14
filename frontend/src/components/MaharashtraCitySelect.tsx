"use client";

import React, { useMemo } from "react";

export const MAHARASHTRA_CITY_TIERS: ReadonlyArray<{
  tierLabel: string;
  cities: readonly string[];
}> = [
  {
    tierLabel: "Tier 1 Cities (Maharashtra)",
    cities: ["Mumbai", "Pune", "Thane", "Navi Mumbai"],
  },
  {
    tierLabel: "Tier 2 Cities (Maharashtra)",
    cities: [
      "Nagpur",
      "Nashik",
      "Chhatrapati Sambhajinagar",
      "Solapur",
      "Kolhapur",
      "Amravati",
      "Sangli",
      "Vasai-Virar",
      "Kalyan-Dombivli",
      "Mira-Bhayandar",
      "Pimpri-Chinchwad",
      "Jalgaon",
      "Akola",
      "Nanded",
      "Ahilyanagar (Ahmednagar)",
      "Latur",
      "Dhule",
    ],
  },
  {
    tierLabel: "Tier 3 Cities (Maharashtra)",
    cities: [
      "Satara",
      "Chandrapur",
      "Parbhani",
      "Ichalkaranji",
      "Jalna",
      "Bhusawal",
      "Panvel",
      "Beed",
      "Gondia",
      "Yavatmal",
      "Wardha",
      "Ratnagiri",
      "Karad",
      "Baramati",
      "Dharashiv (Osmanabad)",
      "Washim",
      "Hingoli",
      "Buldhana",
      "Nandurbar",
      "Alibag",
      "Palghar",
      "Chiplun",
      "Lonavala",
      "Shirdi",
      "Sawantwadi",
      "Mahabaleshwar",
    ],
  },
];

const ALL_MH_CITIES = new Set(
  MAHARASHTRA_CITY_TIERS.flatMap((group) => group.cities)
);

const OTHER_SENTINEL = "__OTHER__";

interface MaharashtraCitySelectProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  className?: string;
  allowOther?: boolean;
}

export function MaharashtraCitySelect({
  value,
  onChange,
  id,
  placeholder = "Select Maharashtra city (Tier 1 / 2 / 3)",
  className = "input-field",
  allowOther = true,
}: MaharashtraCitySelectProps) {
  const isCustom = useMemo(() => {
    const trimmed = value.trim();
    return Boolean(trimmed) && !ALL_MH_CITIES.has(trimmed);
  }, [value]);

  const selectValue = isCustom ? OTHER_SENTINEL : value;

  return (
    <div className="space-y-2">
      <select
        id={id}
        value={selectValue}
        onChange={(e) => {
          const next = e.target.value;
          if (next === OTHER_SENTINEL) {
            onChange(isCustom ? value : " ");
          } else {
            onChange(next);
          }
        }}
        className={className}
      >
        <option value="">{placeholder}</option>
        {MAHARASHTRA_CITY_TIERS.map((group) => (
          <optgroup key={group.tierLabel} label={group.tierLabel}>
            {group.cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </optgroup>
        ))}
        {allowOther && <option value={OTHER_SENTINEL}>Other City (Outside MH)</option>}
      </select>

      {allowOther && selectValue === OTHER_SENTINEL && (
        <input
          value={value.trimStart()}
          onChange={(e) => onChange(e.target.value || " ")}
          placeholder="Enter city name"
          className={className}
        />
      )}
    </div>
  );
}
