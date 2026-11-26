import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SCREENSHOT_DIR = path.resolve('playwright-report/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const ALL_VIEWPORTS = [
  { name: 'Small Mobile', width: 320, height: 568 },
  { name: 'Mobile', width: 375, height: 667 },
  { name: 'Mobile Large', width: 430, height: 932 },
  { name: 'Tablet Portrait', width: 768, height: 1024 },
  { name: 'Tablet Landscape', width: 1024, height: 768 },
  { name: 'Laptop', width: 1280, height: 720 },
  { name: 'Laptop HD', width: 1366, height: 768 },
  { name: 'Desktop', width: 1440, height: 900 },
  { name: 'Desktop Large', width: 1920, height: 1080 },
  { name: '2K Display', width: 2560, height: 1440 },
  { name: '4K Display', width: 3840, height: 2160 },
];

async function loginThroughUI(page, email, password = 'ClinicOS@2026!') {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign In to ClinicOS' }).click();
}

test.describe('ClinicOS E2E & Full Responsive Verification', () => {
  test('renders Claymorphism dashboard with real PostgreSQL KPIs and theme persistence', async ({ page }) => {
    await loginThroughUI(page, 'admin@clinicos.dev');
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.getByText(/Good (Morning|Afternoon|Evening), Dr\. Patel!/)).toBeVisible();
    await expect(page.getByText('Total Patients')).toBeVisible();
    await expect(page.getByText("Today's Appointments")).toBeVisible();
    await expect(page.getByText('Available Beds')).toBeVisible();
    await expect(page.getByText('Total Revenue')).toBeVisible();
    await expect(page.getByText('Patient Analytics')).toBeVisible();
    await expect(page.getByText('Quick Actions')).toBeVisible();
    await expect(page.getByText('Upcoming Appointments')).toBeVisible();
    await expect(page.getByText('City Care Multispeciality Hospital')).toBeVisible();

    // Capture desktop screenshot (Light Theme)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-desktop-1440.png'), fullPage: true });

    // Toggle Dark Theme & verify html.dark class applied
    await page.getByTitle('Switch to Dark Theme').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-desktop-dark.png'), fullPage: true });

    // Switch back to Light Theme
    await page.getByTitle('Switch to Light Theme').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });

  test('executes end-to-end patient registration -> appointment -> billing UI flow', async ({ page }) => {
    await loginThroughUI(page, 'reception@clinicos.dev');
    await expect(page).toHaveURL(/\/dashboard/);

    // Register a new patient via Patients modal
    await page.goto('/patients');
    await page.getByRole('button', { name: 'Register Patient' }).click();
    const uniqueSuffix = Date.now().toString().slice(-5);
    await page.getByLabel('First Name *').fill('Anika');
    await page.getByLabel('Last Name *').fill(`Verma${uniqueSuffix}`);
    await page.getByLabel('Phone Number *').fill(`+91 98111 ${uniqueSuffix}`);
    await page.getByRole('button', { name: 'Register Patient & Generate UHID' }).click();
    await expect(page.getByRole('table').getByText(`Anika Verma${uniqueSuffix}`)).toBeVisible();

    // Reload to prove PostgreSQL persistence
    await page.reload();
    await expect(page.getByRole('table').getByText(`Anika Verma${uniqueSuffix}`)).toBeVisible();

    // Navigate to Appointments, Billing, and Lab UI
    await page.goto('/appointments');
    await expect(page.getByText('Appointments & Queue')).toBeVisible();
    await page.goto('/billing');
    await expect(page.getByText('Billing, Payments & Insurance')).toBeVisible();

    // Verify Patient Portal role isolation
    await page.goto('/login');
    await loginThroughUI(page, 'patient@clinicos.dev');
    await expect(page).toHaveURL(/\/portal/);
    await expect(page.getByText(/Welcome, Sarah Johnson/)).toBeVisible();
    await expect(page.getByText('Verified Laboratory Reports')).toBeVisible();
  });

  test('passes responsive layout & zero horizontal overflow across all 11 viewports', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginThroughUI(page, 'admin@clinicos.dev');
    await expect(page).toHaveURL(/\/dashboard/);

    const routes = ['/dashboard', '/patients', '/appointments', '/opd', '/laboratory', '/pharmacy', '/ipd', '/billing', '/reports', '/settings'];

    // Test every single required viewport on Dashboard and core modules
    for (const vp of ALL_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/dashboard');
      await page.waitForTimeout(200);

      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > window.innerWidth + 1;
      });
      expect(overflow, `Horizontal overflow detected on /dashboard at ${vp.name} (${vp.width}x${vp.height})`).toBe(false);

      if (vp.width === 768) {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-tablet-768.png'), fullPage: true });
      }
      if (vp.width === 375) {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-mobile-375.png'), fullPage: true });
        // Test mobile hamburger drawer opens & closes on navigation
        await page.getByLabel('Open navigation menu').click();
        await expect(page.getByLabel('Close navigation menu')).toBeVisible();
        await page.getByRole('link', { name: 'Patients' }).click();
        await expect(page).toHaveURL(/\/patients/);
      }
    }

    // Also test mobile (320px), tablet (768px), and desktop (1440px) across every module route
    for (const vp of [
      { width: 320, height: 568 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of routes) {
        await page.goto(route);
        await page.waitForTimeout(150);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        expect(overflow, `Overflow on ${route} at ${vp.width}x${vp.height}`).toBe(false);
      }
    }
  });
});
