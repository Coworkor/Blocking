export function verifyGlossary(ctx) {
  const { terms, byId, errors } = ctx;
  const seenTermIds = new Set();

  for (const t of terms) {
    if (!t.id || !t.term || !t.category || !t.plain_english || !t.cynics_translation) {
      errors.push(`Glossary term missing required fields: ${JSON.stringify(t.id)}`);
    }
    if (seenTermIds.has(t.id)) {
      errors.push(`Duplicate glossary term id: ${t.id}`);
    }
    seenTermIds.add(t.id);

    for (const rel of t.related || []) {
      if (!byId.has(rel)) {
        errors.push(`Glossary term '${t.id}' has dangling related link '${rel}'`);
      }
    }
  }
}
