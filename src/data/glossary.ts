import termsRaw from '../content/glossary/terms.json';

export interface GlossaryTerm {
  id: string;
  term: string;
  category: string;
  plain_english: string;
  cynics_translation: string;
  related: string[];
}

export const GLOSSARY_TERMS: GlossaryTerm[] = termsRaw as GlossaryTerm[];

const termMap = new Map<string, GlossaryTerm>(GLOSSARY_TERMS.map((t) => [t.id, t]));

export function getGlossaryTerm(id: string): GlossaryTerm | undefined {
  return termMap.get(id);
}

export function searchGlossaryTerms(query: string): GlossaryTerm[] {
  const q = query.trim().toLowerCase();
  if (!q) return GLOSSARY_TERMS;
  return GLOSSARY_TERMS.filter(
    (t) =>
      t.id.includes(q) ||
      t.term.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q) ||
      t.plain_english.toLowerCase().includes(q) ||
      t.cynics_translation.toLowerCase().includes(q)
  );
}
