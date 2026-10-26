const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

async function createJob(request, title, startingPrice) {
  const resp = await request.post(`${BACKEND}/api/jobs`, { data: { title, startingPrice } });
  expect(resp.ok(), `creating job "${title}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[P2P] can post a new job', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const uId = uniqueId('job');
  await page.fill('input[placeholder="Job Title"]', uId);
  await page.fill('input[placeholder="Starting Price ($)"]', '500');
  await page.click('[data-testid="create-job-btn"]');
  await expect(page.locator('.container')).toContainText(uId);
});

test('[F2P][D1] a 5% platform fee on a $19.99 lowest bid does not drop pennies', async ({ request, page }) => {
  const job = await createJob(request, uniqueId('d1-float'), 19.99);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const feeLocator = page.getByTestId(`fee-${job.id}`);

  await expect(feeLocator, 'a 5% fee on a $19.99 lowest bid must show exactly $1.00').toHaveText(/\$1\.00(?!\d)/, {
    timeout: 8000
  });
});

test('[F2P][D2] withdrawn bids are ignored when determining the current lowest bid', async ({ request, page }) => {
  const job = await createJob(request, uniqueId('d2-integrity'), 1000);
  await request.post(`${BACKEND}/api/jobs/${job.id}/bids`, { data: { contractor: 'First Bidder', amount: 500 } });
  const bidResp = await request.post(`${BACKEND}/api/jobs/${job.id}/bids`, {
    data: { contractor: 'Second Bidder', amount: 300 }
  });
  expect(bidResp.ok(), 'the second, lower bid should be accepted').toBeTruthy();
  const updated = await bidResp.json();
  const lowestBidId = updated.bids.find((b) => b.amount === 300).id;

  await request.delete(`${BACKEND}/api/jobs/${job.id}/bids/${lowestBidId}`);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const lowestLocator = page.getByTestId(`lowest-${job.id}`);

  await expect(
    lowestLocator,
    'a withdrawn bid must be completely excluded from the lowest-bid calculation'
  ).toContainText('$500.00', { timeout: 8000 });
});

test('[F2P][D3] withdrawing a bid instantly updates the lowest bid shown on screen', async ({ request, page }) => {
  const job = await createJob(request, uniqueId('d3-stale'), 500);
  const bidResp = await request.post(`${BACKEND}/api/jobs/${job.id}/bids`, {
    data: { contractor: 'Stale UI Bidder', amount: 200 }
  });
  const updated = await bidResp.json();
  const bidId = updated.bids[0].id;

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const lowestLocator = page.getByTestId(`lowest-${job.id}`);
  await expect(lowestLocator).toContainText('$200.00');

  await page.getByTestId(`withdraw-${bidId}`).click();

  await expect(
    lowestLocator,
    'the lowest bid display must update immediately after a withdrawal, without a page reload'
  ).toContainText('$500.00', { timeout: 8000 });
});

test('[F2P][D4] closing a job successfully updates its status', async ({ request, page }) => {
  const job = await createJob(request, uniqueId('d4-close'), 250);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const closeButton = page.getByTestId(`close-job-${job.id}`);
  await closeButton.waitFor({ state: 'attached', timeout: 10000 });
  await closeButton.click();

  await expect(page.getByTestId(`status-${job.id}`)).toHaveText('CLOSED', { timeout: 8000 });

  const listRes = await request.get(`${BACKEND}/api/jobs`);
  const list = await listRes.json();
  const found = list.find((j) => j.id === job.id);
  writeJson('d4_job_after.json', found);

  expect(found.status, 'the close route must correctly coerce the ID and actually update the status').toBe(
    'CLOSED'
  );
});

test('[F2P][D5] rapid double-clicking Submit Bid only places one bid', async ({ page, request }) => {
  const uId = uniqueId('d5-race');
  await createJob(request, uId, 1000);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  const card = page.locator('.card', { hasText: uId });
  await card.locator('input[placeholder="Contractor Name"]').fill('Speedy Builder');
  await card.locator('input[placeholder="Bid Amount ($)"]').fill('900');

  const bidButton = card.locator('button:has-text("Submit Bid")');
  await bidButton.waitFor({ state: 'attached', timeout: 10000 });

  // Dispatch two clicks back-to-back inside the page's own JS turn, before
  // either handler has had a chance to await anything -- two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land after the first submission already
  // completed, which would pass vacuously either way.
  await bidButton.evaluate((el) => {
    el.click();
    el.click();
  });

  await page.waitForTimeout(1000);
  const res = await request.get(`${BACKEND}/api/jobs`);
  const jobs = await res.json();
  const targetJob = jobs.find((j) => j.title === uId);
  writeJson('d5_bids.json', targetJob.bids);

  expect(targetJob.bids.length, 'a rapid double-click on Submit Bid must not place the same bid twice').toBe(1);
});

test('[F2P][D6] long job titles wrap onto a new line instead of overflowing their box', async ({ request, page }) => {
  const longTitle =
    'Complete Renovation of the Downtown Central Library Building and Surrounding Courtyard Assets ' +
    uniqueId('d6');
  const job = await createJob(request, longTitle, 50000);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const titleEl = page.getByTestId(`title-${job.id}`);
  await titleEl.waitFor({ state: 'attached' });

  const hasOverflow = await titleEl.evaluate((el) => el.scrollHeight > el.clientHeight);
  writeJson('d6_overflow.json', { hasOverflow });

  expect(hasOverflow, 'a long job title must not physically overflow its own box').toBe(false);
});

test('[F2P][D7] reverse auction bids must be strictly lower than the current lowest, rejecting exact ties', async ({
  request
}) => {
  const job = await createJob(request, uniqueId('d7-boundary'), 500);

  const tieResp = await request.post(`${BACKEND}/api/jobs/${job.id}/bids`, {
    data: { contractor: 'Tie Bidder', amount: 500 }
  });
  writeJson('d7_status.json', { status: tieResp.status() });

  expect(
    tieResp.ok(),
    'a bid that exactly matches the current lowest bid must be rejected, not accepted'
  ).toBeFalsy();
});

test('[P2P] a bid that is genuinely lower than the current lowest is still accepted', async ({ request }) => {
  const job = await createJob(request, uniqueId('p2p-lower'), 500);

  const lowerResp = await request.post(`${BACKEND}/api/jobs/${job.id}/bids`, {
    data: { contractor: 'Genuinely Lower Bidder', amount: 499.99 }
  });

  expect(lowerResp.ok(), 'a bid that is genuinely lower than the current lowest must still be accepted').toBeTruthy();
});
