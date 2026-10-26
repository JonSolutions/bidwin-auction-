const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory data store. Kept intentionally simple since the app only
// needs to survive a single server process lifetime for this exercise.
let jobs = [];
let nextJobId = 1;
let nextBidId = 1;

function findJob(id) {
  return jobs.find((j) => j.id === id) || null;
}

function enrichJob(job) {
  const amounts = job.bids.map((b) => b.amount);
  const lowestBid = amounts.length > 0 ? Math.min(...amounts) : job.startingPrice;
  const platformFee = Math.floor(lowestBid * 0.05 * 100) / 100;
  return { ...job, lowestBid, platformFee, bids: job.bids.filter((b) => !b.withdrawn) };
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/jobs', (req, res) => {
  res.json(jobs.map(enrichJob));
});

app.post('/api/jobs', (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const startingPrice = Number(req.body.startingPrice);
  if (!title || !Number.isFinite(startingPrice) || startingPrice <= 0) {
    return res.status(400).json({ error: 'title and a positive starting price are required' });
  }
  const newJob = { id: nextJobId++, title, startingPrice, status: 'OPEN', bids: [] };
  jobs.push(newJob);
  res.status(201).json(enrichJob(newJob));
});

app.put('/api/jobs/:id/close', (req, res) => {
  const id = req.params.id;
  const job = findJob(id);
  if (!job) {
    return res.status(404).json({ error: `no job with id ${id}` });
  }
  job.status = 'CLOSED';
  res.status(200).json(enrichJob(job));
});

app.post('/api/jobs/:id/bids', (req, res) => {
  const id = Number(req.params.id);
  const job = findJob(id);
  if (!job) {
    return res.status(404).json({ error: `no job with id ${id}` });
  }
  if (job.status === 'CLOSED') {
    return res.status(400).json({ error: 'this job is closed' });
  }
  const contractor = typeof req.body.contractor === 'string' ? req.body.contractor.trim() : '';
  const amount = Number(req.body.amount);
  if (!contractor || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'contractor and a positive bid amount are required' });
  }

  const activeBids = job.bids.filter((b) => !b.withdrawn);
  const currentLowest = activeBids.length > 0 ? Math.min(...activeBids.map((b) => b.amount)) : job.startingPrice;

  if (amount > currentLowest) {
    return res.status(400).json({ error: 'bid must be strictly lower than the current lowest bid' });
  }

  const newBid = { id: nextBidId++, contractor, amount, withdrawn: false };
  job.bids.push(newBid);
  res.status(201).json(enrichJob(job));
});

app.delete('/api/jobs/:jobId/bids/:bidId', (req, res) => {
  const jobId = Number(req.params.jobId);
  const bidId = Number(req.params.bidId);
  const job = findJob(jobId);
  if (!job) {
    return res.status(404).json({ error: `no job with id ${jobId}` });
  }
  const bid = job.bids.find((b) => b.id === bidId);
  if (!bid) {
    return res.status(404).json({ error: `no bid with id ${bidId}` });
  }
  bid.withdrawn = true;
  res.status(200).json(enrichJob(job));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`BidWin backend listening on port ${PORT}`);
});

module.exports = app;
