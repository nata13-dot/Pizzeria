import { createContext, useContext } from "react";

export const FontScaleContext = createContext(1);
export const useFontScale = () => useContext(FontScaleContext);
