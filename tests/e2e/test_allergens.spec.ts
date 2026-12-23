import { test, expect } from '@playwright/test';
import { setupMockApi } from './fixtures/mock-api';

test.beforeEach(async ({ page }) => {
  await setupMockApi(page);
  await page.goto('/');
  await page.waitForSelector('.card');
});

test('gluten chip hides recipes with pasta or bread ingredients', async ({ page }) => {
  const totalBefore = await page.locator('.card').count();
  await page.locator('#allergenChips [data-allergen="gluten"]').click();
  const totalAfter = await page.locator('.card').count();
  expect(totalAfter).toBeLessThan(totalBefore);
  await expect(page.locator('.card[data-title="Garlic Butter Pasta with Parmesan"]')).not.toBeVisible();
  await expect(page.locator('.card[data-title="Lemon Herb Chicken Thighs & Potatoes"]')).toBeVisible();
});

test('selecting two allergens applies AND logic (fewer or equal results)', async ({ page }) => {
  await page.locator('#allergenChips [data-allergen="gluten"]').click();
  const glutenCount = await page.locator('.card').count();
  await page.locator('#allergenChips [data-allergen="dairy"]').click();
  const bothCount = await page.locator('.card').count();
  expect(bothCount).toBeLessThanOrEqual(glutenCount);
});

test('clicking an active allergen chip deactivates it and restores recipes', async ({ page }) => {
  const totalBefore = await page.locator('.card').count();
  await page.locator('#allergenChips [data-allergen="gluten"]').click();
  const filtered = await page.locator('.card').count();
  expect(filtered).toBeLessThan(totalBefore);
  await page.locator('#allergenChips [data-allergen="gluten"]').click();
  await expect(page.locator('.card')).toHaveCount(totalBefore);
});

test('clear filters deactivates all allergen chips', async ({ page }) => {
  await page.locator('#allergenChips [data-allergen="gluten"]').click();
  await page.locator('#allergenChips [data-allergen="dairy"]').click();
  await expect(page.locator('#allergenChips [aria-pressed="true"]')).toHaveCount(2);
  await page.click('#clearBtn');
  await expect(page.locator('#allergenChips [aria-pressed="true"]')).toHaveCount(0);
  const totalAfter = await page.locator('.card').count();
  expect(totalAfter).toBeGreaterThan(0);
});

test('allergen chips catch hidden sources (halloumi, soy sauce)', async ({ page }) => {
  await page.locator('#allergenChips [data-allergen="dairy"]').click();
  await expect(page.locator('.card[data-title="Halloumi Wrap with Sweet Chilli"]')).toHaveCount(0);
  await page.locator('#allergenChips [data-allergen="dairy"]').click();
  await page.locator('#allergenChips [data-allergen="gluten"]').click();
  await expect(page.locator('.card[data-title="Egg Fried Rice"]')).toHaveCount(0);
});

test('allergen chips hide the recipes they used to miss, and keep safe ones', async ({ page }) => {
  const cases = [
    { allergen: 'gluten', hidden: ['Smoked Salmon & Scrambled Eggs on Bagels', 'One-Pan Lemon Chicken Orzo', 'Spinach & Feta Filo Pie', 'Pork & Apple Burgers'] },
    { allergen: 'fish', hidden: ['Fish Finger Wraps with Tartare Sauce'] },
    { allergen: 'sesame', hidden: ['Falafel Wrap with Hummus'] },
    // Coconut milk and butter beans are not dairy.
    { allergen: 'dairy', hidden: ['Garlic Butter Pasta with Parmesan'], shown: ['Coconut Chickpea Curry', 'Beef Mince & Butter Bean Stew'] },
  ];
  for (const { allergen, hidden, shown = [] } of cases) {
    const chip = page.locator(`#allergenChips [data-allergen="${allergen}"]`);
    for (const title of hidden) await expect(page.locator(`.card[data-title="${title}"]`)).toHaveCount(1);
    await chip.click();
    await expect(page.locator('#allergenChips .allergen-note')).toBeVisible();
    for (const title of hidden) await expect(page.locator(`.card[data-title="${title}"]`)).toHaveCount(0);
    for (const title of shown) await expect(page.locator(`.card[data-title="${title}"]`)).toHaveCount(1);
    await chip.click();
  }
});
