import { IntlMessageFormat } from "intl-messageformat";
import { englishMessages } from "#english-messages";

export type Locale = "ko" | "en";
export type MessageValues = Record<string, string | number | Date>;
export type Translator = (source: string, values?: MessageValues) => string;
export const localeCookieName = "moviemo-language";

export function isLocale(value: unknown): value is Locale {
  return value === "ko" || value === "en";
}

export function resolveLocale(preference: unknown, languages: readonly string[]): Locale {
  if (isLocale(preference)) return preference;

  for (const language of languages) {
    const baseLanguage = language.trim().toLowerCase().split(/[-_]/)[0];
    if (isLocale(baseLanguage)) return baseLanguage;
  }
  return languages.length ? "en" : "ko";
}

// 브라우저가 보낸 언어 순서가 우선순위와 다를 수 있다. q=0은 사용할 수 없는 언어다.
export function parseAcceptedLanguages(header: string | null) {
  if (!header) return [];
  return header.split(",")
    .map(entry => {
      const [language, weight] = entry.trim().split(/\s*;\s*q=/i);
      return { language, priority: weight === undefined ? 1 : Number(weight) };
    })
    .filter(({ language, priority }) => language && language !== "*" && priority > 0 && priority <= 1)
    .sort((left, right) => right.priority - left.priority)
    .map(({ language }) => language);
}

// 메뉴 같은 정적 배열의 원문도 추출 대상에 포함하고 실제 번역은 렌더링 시점에 한다.
export function defineMessage<const Source extends string>(source: Source): Source {
  return source;
}

function createTranslator(locale: Locale): Translator {
  const formats = new Map<string, IntlMessageFormat>();

  return (source, values) => {
    const translation = locale === "en" && englishMessages && Object.hasOwn(englishMessages, source)
      ? englishMessages[source]
      : "";
    const message = translation || source;
    if (!values) return message;

    let format = formats.get(source);
    if (!format) {
      format = new IntlMessageFormat(message, translation ? "en" : "ko", undefined, {
        ignoreTag: true,
      });
      formats.set(source, format);
    }
    return String(format.format(values));
  };
}

const translators = { ko: createTranslator("ko"), en: createTranslator("en") };

export function isLocaleReady(locale: Locale) {
  return locale === "ko" || englishMessages !== undefined;
}

export function getTranslator(locale: Locale): Translator {
  return isLocaleReady(locale) ? translators[locale] : translators.ko;
}
