import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import en from "./locales/en.json";
import fr from "./locales/fr.json";

type MessageKey = keyof typeof en;
type Catalog = Partial<Record<MessageKey, string>>;
const catalogs = { en, fr: fr satisfies Catalog };
export type Language = keyof typeof catalogs;
type Parameters = Record<string, string | number>;

const storageKey = "red-rising-language";
const LanguageContext = createContext({
  language: "en" as Language,
  setLanguage: (_language: Language) => {},
});

function isLanguage(value: string | null): value is Language {
  return value !== null && Object.hasOwn(catalogs, value);
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem(storageKey);
    if (isLanguage(saved)) return saved;
    const browserLanguage = navigator.language.toLowerCase().split("-")[0];
    return isLanguage(browserLanguage) ? browserLanguage : "en";
  });

  useEffect(() => {
    localStorage.setItem(storageKey, language);
    document.documentElement.lang = language;
  }, [language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useText() {
  const language = useLanguage();
  return useCallback(
    (key: MessageKey, params: Parameters = {}) => {
      const catalog: Catalog = catalogs[language];
      const message = catalog[key] ?? en[key];
      return message.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
        Object.hasOwn(params, name) ? String(params[name]) : placeholder,
      );
    },
    [language],
  );
}

export function useLanguage() {
  return useContext(LanguageContext).language;
}

export function colorLabel(color: string, language: Language): string {
  const key = `color.${color}` as MessageKey;
  if (!Object.hasOwn(en, key)) return color;
  const catalog: Catalog = catalogs[language];
  return catalog[key] ?? en[key];
}

export function LanguagePicker() {
  const { language, setLanguage } = useContext(LanguageContext);
  const text = useText();
  return (
    <select
      className="shrink-0 rounded border border-white/20 bg-[#120c0e] px-1.5 py-1 text-xs"
      aria-label={text("language.language")}
      value={language}
      onChange={(event) => {
        const value = event.target.value;
        if (isLanguage(value)) setLanguage(value);
      }}
    >
      {Object.keys(catalogs).map((code) => (
        <option key={code} value={code} lang={code}>{code.toUpperCase()}</option>
      ))}
    </select>
  );
}
