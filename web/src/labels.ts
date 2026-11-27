import type { Category, Tag } from '@raahgir/engine';

export const TAG_LABELS: Record<Tag, string> = {
  history: 'History',
  architecture: 'Architecture',
  spiritual: 'Temples and darshan',
  photography: 'Photography',
  views: 'Views',
  shopping: 'Shopping',
  crafts: 'Crafts',
  'street-food': 'Street food',
  'fine-dining': 'Fine dining',
  nature: 'Nature',
  quiet: 'Quiet places',
  adventure: 'Adventure',
  'culture-show': 'Folk shows',
  science: 'Science',
  kids: 'Made for kids',
};

export const CATEGORY_LABELS: Record<Category, string> = {
  fort: 'Fort',
  palace: 'Palace',
  temple: 'Temple',
  museum: 'Museum',
  market: 'Market',
  food: 'Food',
  nature: 'Nature and wildlife',
  viewpoint: 'Viewpoint',
  experience: 'Experience',
};

/** The theme's six categories; each kind of place maps to one so colours keep their meaning. */
export type ThemeCategory = 'heritage' | 'nature' | 'spiritual' | 'coast' | 'food' | 'adventure';

export const THEME_CATEGORY: Record<Category, ThemeCategory> = {
  fort: 'heritage',
  palace: 'heritage',
  museum: 'heritage',
  temple: 'spiritual',
  market: 'food',
  food: 'food',
  nature: 'nature',
  viewpoint: 'coast',
  experience: 'adventure',
};

export function formatDate(date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', options);
}

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
