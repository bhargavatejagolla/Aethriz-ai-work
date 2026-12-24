export interface NamedConcept {
  id: string;
  name: string;
  elements: string[];
}

/**
 * The structures for a body area. The male and female models name things differently, so callers list
 * several names: an exact match wins, otherwise every concept containing one of them is combined.
 */
export function findConcept(concepts: NamedConcept[], queries: string[]): NamedConcept | null {
  const wanted = queries.map((query) => query.toLowerCase());
  for (const query of wanted) {
    const exact = concepts.find((concept) => concept.name.toLowerCase() === query);
    if (exact) return exact;
  }
  const matches = concepts.filter((concept) => wanted.some((query) => concept.name.toLowerCase().includes(query)));
  if (matches.length === 0) return null;
  return { ...matches[0], elements: Array.from(new Set(matches.flatMap((concept) => concept.elements))) };
}
