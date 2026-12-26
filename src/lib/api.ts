/* All calls to the Python API (api/main.py) live here. Each one throws
   if the server answers with an error status, so a failed request can
   never be mistaken for real data (e.g. an error body saved as the plan). */
import type { HistoryWeek, Plan, Rating, Ratings, Recipe } from '../types';
import type { DayKey, Week } from '../types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

function sendJson<T>(url: string, method: string, body: unknown): Promise<T> {
  return request<T>(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// The week goes in the address only for next week, so an API too old to know
// about it answers with an error instead of changing this week by mistake.
const before = (week: Week) => (week === 'next' ? 'next/' : '');
const after = (week: Week) => (week === 'next' ? '/next' : '');

export const api = {
  // Static files served alongside the page
  getRecipes: () => request<Recipe[]>('recipes.json'),
  getRecipeIndex: () => request<{ title: string }[]>('recipes/_index.json'),

  getPlan: (week: Week) => request<Plan>(`/api/plan${after(week)}`),
  setDay: (week: Week, day: DayKey, recipe: string | null, servings?: number) =>
    sendJson<Plan>(`/api/plan/${before(week)}${day}`, 'PATCH', recipe === null ? { recipe: null } : { recipe, servings }),

  getRatings: () => request<Ratings>('/api/ratings'),
  setRating: (title: string, rating: Rating | null) =>
    sendJson<Ratings>(`/api/ratings/${encodeURIComponent(title)}`, 'PUT', { rating }),

  getTemplateNames: () => request<string[]>('/api/templates'),
  saveTemplate: (name: string, plan: Plan) => sendJson<unknown>('/api/templates', 'POST', { name, plan }),
  applyTemplate: (week: Week, name: string) =>
    request<Plan>(`/api/templates/${encodeURIComponent(name)}/apply${after(week)}`, { method: 'POST' }),
  deleteTemplate: (name: string) =>
    request<unknown>(`/api/templates/${encodeURIComponent(name)}`, { method: 'DELETE' }),

  getHistoryWeeks: () => request<HistoryWeek[]>('/api/plan/history'),
  getHistoryWeek: (weekKey: string) => request<Plan>(`/api/plan/history/${weekKey}`),
  copyHistoryWeek: (week: Week, weekKey: string) =>
    request<Plan>(`/api/plan/history/${weekKey}/copy${after(week)}`, { method: 'POST' }),
};
