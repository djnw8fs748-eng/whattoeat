import { test, expect } from '@playwright/test';
import { setupMockApi } from './fixtures/mock-api';
import { addRecipeToDay } from './fixtures/ui';

test.beforeEach(async ({ page }) => {
  await setupMockApi(page);
  await page.goto('/');
  await page.waitForSelector('.card');
});

test('planning a recipe shows its ingredients in the shopping list', async ({ page }) => {
  await addRecipeToDay(page, 'Garlic Butter Pasta with Parmesan', 'mon');

  await page.click('[data-testid="planTab"]');
  await expect(page.locator('#shoppingSection')).toBeVisible();
  const items = page.locator('#shoppingGrid .shopping-item label');
  await expect(items).not.toHaveCount(0);
});

test('matching ingredients are merged and summed across planned recipes', async ({ page }) => {
  // Both recipes contain garlic — quantities should sum, not just dedupe
  await addRecipeToDay(page, 'One-Pan Tomato & Basil Pasta', 'mon');
  await addRecipeToDay(page, 'Creamy Chicken & Bacon Pasta', 'tue');

  await page.click('[data-testid="planTab"]');

  const items = page.locator('#shoppingGrid .shopping-item label');
  const texts = await items.allTextContents();
  const garlicItems = texts.filter(t => t.toLowerCase().includes('garlic'));
  expect(garlicItems).toHaveLength(1);
  // Sum must be a number, not the original unscaled per-recipe quantity string
  expect(garlicItems[0]).toMatch(/^\d+(\.\d+)?\s*cloves garlic/i);
});

test('shopping list quantities scale with a day\'s servings', async ({ page }) => {
  const card = page.locator('.card[data-title="Garlic Butter Pasta with Parmesan"]');
  await card.getByTestId('add-plan-btn').click();
  await page.locator('#dayPickerServingsPlus').click(); // 2 -> 3
  await page.locator('#dayPickerList .day-picker-row[data-day="mon"]').dispatchEvent('click');

  await page.click('[data-testid="planTab"]');
  const spaghettiItem = page.locator('#shoppingGrid .shopping-item label', { hasText: 'spaghetti or linguine' });
  await expect(spaghettiItem).toContainText('300g');
});

test('shopping list items are grouped by aisle, alphabetical within each group', async ({ page }) => {
  await addRecipeToDay(page, 'One-Pan Tomato & Basil Pasta', 'mon');
  await addRecipeToDay(page, 'Creamy Chicken & Bacon Pasta', 'tue');

  await page.click('[data-testid="planTab"]');

  // Rendered labels lead with quantity ("300g spaghetti"), so ordering is
  // driven by each row's normalized ingredient name, exposed via data-sort-key
  // for testability, rather than by the full displayed string. Items are
  // grouped by aisle (Produce, Meat & Fish, ...), so sort order only holds
  // within each group, not across the whole list.
  const groups = page.locator('.shopping-group');
  await expect(groups).not.toHaveCount(0);

  const groupCount = await groups.count();
  for (let i = 0; i < groupCount; i++) {
    const sortKeys = await groups.nth(i).locator('.shopping-item')
      .evaluateAll(els => els.map(el => el.getAttribute('data-sort-key')));
    const sorted = [...sortKeys].sort((a, b) => (a ?? '').localeCompare(b ?? ''));
    expect(sortKeys).toEqual(sorted);
  }
});

test('copy list button briefly shows "Copied!" text', async ({ page }) => {
  await addRecipeToDay(page, 'Garlic Butter Pasta with Parmesan', 'mon');
  await page.click('[data-testid="planTab"]');

  // Mock clipboard API in case the browser sandbox blocks it
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.resolve() },
      writable: true,
      configurable: true,
    });
  });

  await page.click('#copyListBtn');
  await expect(page.locator('#copyListBtn')).toHaveText('Copied!');

  // Text resets after 1800ms
  await expect(page.locator('#copyListBtn')).toHaveText('Copy list', { timeout: 3000 });
});

test('copy list works on plain http://, where navigator.clipboard is missing', async ({ page }) => {
  await addRecipeToDay(page, 'Garlic Butter Pasta with Parmesan', 'mon');
  await page.click('[data-testid="planTab"]');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));

  await page.click('#copyListBtn');
  await expect(page.locator('#copyListBtn')).toHaveText('Copied!');

  // Paste it somewhere to prove the text really was copied.
  await page.click('[data-testid="browseTab"]');
  await page.locator('#searchInput').focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.locator('#searchInput')).toHaveValue(/parmesan/i);
});

test('asparagus, tinned tomatoes and steak land in the right aisles', async ({ page }) => {
  await addRecipeToDay(page, 'Salmon & Asparagus Sheet Pan', 'mon');
  await addRecipeToDay(page, 'Simple Chilli Con Carne', 'tue');
  await addRecipeToDay(page, 'Steak & Rocket Salad with Balsamic', 'wed');
  await page.click('[data-testid="planTab"]');
  const aisle = (name: string) => page.locator('.shopping-group', { has: page.getByRole('heading', { name, exact: true }) });
  await expect(aisle('Produce')).toContainText('asparagus');
  await expect(aisle('Pantry')).toContainText('chopped tomatoes');
  await expect(aisle('Meat & Fish')).toContainText('steaks');
});

test('pantry seasonings land in Pantry, not Produce, despite containing a produce word', async ({ page }) => {
  // "chilli flakes" and "salt and pepper" both contain a Produce keyword
  // ("chilli", "pepper") as a substring, but as dried/jarred seasonings they
  // belong in Pantry — regression test for that keyword-collision bug.
  await addRecipeToDay(page, 'Fried Egg & Avocado Toast', 'mon');
  await page.click('[data-testid="planTab"]');

  const pantryGroup = page.locator('.shopping-group', { has: page.locator('.shopping-group-heading', { hasText: 'Pantry' }) });
  const produceGroup = page.locator('.shopping-group', { has: page.locator('.shopping-group-heading', { hasText: 'Produce' }) });

  await expect(pantryGroup.locator('.shopping-item label', { hasText: 'chilli flakes' })).toHaveCount(1);
  await expect(pantryGroup.locator('.shopping-item label', { hasText: 'salt and pepper' })).toHaveCount(1);
  await expect(produceGroup.locator('.shopping-item label', { hasText: 'chilli flakes' })).toHaveCount(0);
  await expect(produceGroup.locator('.shopping-item label', { hasText: 'salt and pepper' })).toHaveCount(0);

  // Fresh avocado should still land in Produce.
  await expect(produceGroup.locator('.shopping-item label', { hasText: 'avocado' })).toHaveCount(1);
});

test('chicken is grouped under Meat & Fish', async ({ page }) => {
  await addRecipeToDay(page, 'Creamy Chicken & Bacon Pasta', 'mon');
  await page.click('[data-testid="planTab"]');
  const meat = page.locator('.shopping-group', { has: page.locator('.shopping-group-heading', { hasText: 'Meat & Fish' }) });
  await expect(meat).toContainText(/chicken/i);
});

test('ticked items survive the background plan poll', async ({ page }) => {
  // Take control of the page's clock so the 15-second refresh can be fired on demand.
  await page.clock.install();
  await page.goto('/');
  await page.waitForSelector('.card');

  await addRecipeToDay(page, 'Garlic Butter Pasta with Parmesan', 'mon');
  await page.click('[data-testid="planTab"]');
  const item = page.locator('#shoppingGrid .shopping-item').first();
  await item.locator('label').click();
  await expect(item.locator('input[type="checkbox"]')).toBeChecked();

  const poll = page.waitForRequest(req => req.method() === 'GET' && new URL(req.url()).pathname === '/api/plan');
  await page.clock.runFor(16000);
  await poll;
  await expect(item.locator('input[type="checkbox"]')).toBeChecked();
});
