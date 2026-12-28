import type { Locale } from './localeFormat';

/** Menu text in languages other than the English columns. */
export type Translations = {
  my?: { name?: string; description?: string };
};

interface Translatable {
  name: string;
  description?: string | null;
  translations?: Translations | null;
}

/** A category's or dish's text in the given language, falling back to the English text. */
export function localizedText(row: Translatable, locale: Locale): { name: string; description: string } {
  const translated = locale === 'my' ? row.translations?.my : undefined;

  return {
    name: translated?.name || row.name,
    description: translated?.description || row.description || '',
  };
}
