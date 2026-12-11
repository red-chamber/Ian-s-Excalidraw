import { defaultLang, languages } from "@excalidraw/excalidraw";
import LanguageDetector from "i18next-browser-languagedetector";

export const languageDetector = new LanguageDetector();

languageDetector.init({
  languageUtils: {},
});

export const getPreferredLanguage = () => {
  const detected = languageDetector.detect();
  const preferred = Array.isArray(detected) ? detected : [detected];
  for (const code of [
    ...preferred,
    ...(navigator.languages ?? []),
    navigator.language,
  ]) {
    const prefix = code?.toLowerCase().split("-")[0];
    const supported = languages.find(
      (lang) => lang.code.toLowerCase().split("-")[0] === prefix,
    );
    if (supported) {
      return supported.code;
    }
  }
  return defaultLang.code;
};
