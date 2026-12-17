import type { ReactNode } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { Icon } from "./Icon";
import { c, kbd, useFill } from "./theme";

type Props = Omit<PressableProps, "style" | "children"> & { style?: StyleProp<ViewStyle>; children: ReactNode };

/**
 * Fila de una lista que abre algo: se ilumina al tocarla y lleva la flecha › de iOS,
 * para que se entienda sin explicación que se puede tocar.
 */
export function RowButton({ style, children, ...props }: Props) {
  const fill = useFill();
  return (
    <Pressable accessibilityRole="button" {...props}
      style={({ pressed, hovered, focused }: { pressed: boolean; hovered?: boolean; focused?: boolean }) => [
        { backgroundColor: fill, borderWidth: 2, borderColor: "transparent" },
        style,
        (pressed || hovered) && { backgroundColor: c.raised === fill ? c.muted : c.raised },
        focused && kbd() && { borderColor: c.focus },
      ]}>
      {children}
      <Icon name="chevron-forward" size={18} color={c.textSubtle} />
    </Pressable>
  );
}
