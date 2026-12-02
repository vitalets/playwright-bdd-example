import { expect } from '@playwright/test';
import { Given, When, Then } from './fixtures';

Given('I am on the users list', async ({ page }) => {
  await page.goto('/');
});

When('I click the first user', async ({ page }) => {
  await page.getByTestId('user-row').first().click();
});

Then('I see heading {string}', { bddExpr: true }, async ({ page }, text) => {
  await expect(page.getByRole('heading', { name: text })).toBeVisible();
});

Then('I see :count{int} users in the table', { bddExpr: true }, async ({ page, $step }) => {
  await expect(page.getByTestId('user-row')).toHaveCount($step.params.count);
});

Then('I see the name {string}', async ({ page }, name: string) => {
  await expect(page.getByRole('heading', { name })).toBeVisible();
});
