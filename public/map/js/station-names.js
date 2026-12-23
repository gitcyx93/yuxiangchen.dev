// Station identities come from the original Japanese railway data. Display names are language-specific;
// never back-translate a Chinese label to create Japanese or English signage.
export function stationDisplayName(name, translated, lang, full = true) {
  const values = translated?.[name];
  const base = (values && typeof values === 'object' ? values[lang] ?? values.ja ?? values.en ?? values.zh : values) || name;
  if (!full || /港$/.test(name)) return base; // Ferry terminals are not railway stations.
  if (lang === 'ja') return /駅$/.test(base) ? base : `${base}駅`;
  if (lang === 'en') return /\b(?:Station|Sta\.)$/.test(base) ? base : `${base} Station`;
  return /(?:站|车站)$/.test(base) ? base : `${base}站`;
}
