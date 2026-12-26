import { test, expect } from '@playwright/test';
import { setupMockApi } from './fixtures/mock-api';
import { addRecipeToDay, chooseOption } from './fixtures/ui';

const PASTA = 'Garlic Butter Pasta with Parmesan';
const TOMATO = 'One-Pan Tomato & Basil Pasta';

test.beforeEach(async ({ page }) => {
  await setupMockApi(page, { mon: { recipe: PASTA, servings: 2 } }, {
    '2026-08-03': { mon: null, tue: { recipe: TOMATO, servings: 2 }, wed: null, thu: null, fri: null, sat: null, sun: null },
  });
  await page.goto('/');
  await page.waitForSelector('.card');
});

test('planning next week leaves this week alone and gives it its own shopping list', async ({ page }) => {
  const card = page.locator(`.card[data-title="${TOMATO}"]`);
  await card.getByTestId('add-plan-btn').click();
  await page.locator('#dayPicker').getByTestId('week-next').dispatchEvent('click');
  await page.locator('#dayPickerList .day-picker-row[data-day="mon"]').dispatchEvent('click');
  await expect(page.locator('#dayPicker')).toBeHidden();

  await page.click('[data-testid="planTab"]');
  await expect(page.locator('#planGrid')).toContainText(TOMATO);
  await expect(page.locator('#shoppingSection')).toContainText('chopped tomatoes');

  await page.getByTestId('week-this').click();
  await expect(page.locator('#planGrid')).toContainText(PASTA);
  await expect(page.locator('#planGrid')).not.toContainText(TOMATO);
  await expect(page.locator('#shoppingSection')).not.toContainText('chopped tomatoes');
});

test('a past week can be copied into next week', async ({ page }) => {
  await page.click('[data-testid="planTab"]');
  await page.getByTestId('week-next').click();
  await page.click('#historyBtn');
  await chooseOption(page, '#historyWeekList', '2026-08-03 (1 planned)');
  await page.click('#historyCopyBtn');
  await expect(page.getByRole('dialog')).toContainText("next week's plan");
  await page.click('#confirmModalOk');
  await expect(page.locator('#planGrid')).toContainText(TOMATO);

  await page.getByTestId('week-this').click();
  await expect(page.locator('#planGrid')).toContainText(PASTA);
});
