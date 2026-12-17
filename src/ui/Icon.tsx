import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { c } from "./theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];

/** Icono de estilo iOS. Es decorativo: el texto o la etiqueta accesible del botón dicen qué hace. */
export function Icon({ name, size = 22, color = c.text }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} aria-hidden accessibilityElementsHidden importantForAccessibility="no" />;
}
