import { THEME } from "@excalidraw/excalidraw";
import { useLayoutEffect, useState } from "react";

import type { Theme } from "@excalidraw/element/types";

import { STORAGE_KEYS } from "./app_constants";

export const useHandleAppTheme = () => {
  const [appTheme, setAppTheme] = useState<Theme>(() =>
    localStorage.getItem(STORAGE_KEYS.LOCAL_STORAGE_THEME) === THEME.DARK
      ? THEME.DARK
      : THEME.LIGHT,
  );

  useLayoutEffect(() => {
    localStorage.setItem(STORAGE_KEYS.LOCAL_STORAGE_THEME, appTheme);
  }, [appTheme]);

  return { appTheme, setAppTheme };
};
