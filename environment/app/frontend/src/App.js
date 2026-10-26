import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

function JobCard({ job, bidValue, onBidChange, onClose, onBid, onWithdraw }) {
  async function handleBidSubmit(e) {
    e.preventDefault();
    await onBid(job.id);
  }

  return (
    <div className="card" data-testid={`job-${job.id}`}>
      <div className="header-row">
        <div>
          <h2 className="job-title" data-testid={`title-${job.id}`}>
            {job.title}
          </h2>
          <span className="lowest-bid-label" data-testid={`lowest-${job.id}`}>
            Current Lowest Bid: <strong>${job.lowestBid.toFixed(2)}</strong>
          </span>
          <div style={{ color: '#718096', fontSize: '14px', marginTop: '4px' }} data-testid={`fee-${job.id}`}>
            Est. Platform Fee (5%): ${job.platformFee.toFixed(2)}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className={`status-${job.status}`} data-testid={`status-${job.id}`}>
            {job.status}
          </div>
          {job.status === 'OPEN' && (
            <button
              className="btn-small btn-danger"
              style={{ marginTop: '10px' }}
              onClick={() => onClose(job.id)}
              data-testid={`close-job-${job.id}`}
            >
              Close Job
            </button>
          )}
        </div>
      </div>

      {job.status === 'OPEN' && (
        <form
          onSubmit={handleBidSubmit}
          style={{ marginBottom: '20px', padding: '15px', background: '#f7fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}
        >
          <input
            value={bidValue.contractor || ''}
            onChange={(e) => onBidChange(job.id, 'contractor', e.target.value)}
            placeholder="Contractor Name"
            required
            style={{ width: '200px' }}
          />
          <input
            value={bidValue.amount || ''}
            onChange={(e) => onBidChange(job.id, 'amount', e.target.value)}
            type="number"
            step="0.01"
            placeholder="Bid Amount ($)"
            required
            style={{ width: '130px' }}
          />
          <button type="submit" className="btn-action" data-testid={`bid-btn-${job.id}`}>
            Submit Bid
          </button>
        </form>
      )}

      <div>
        <h4 style={{ margin: '0 0 10px 0' }}>Active Bids:</h4>
        {job.bids.length === 0 && <p style={{ color: '#a0aec0', margin: 0 }}>No bids placed yet.</p>}
        {job.bids.map((b) => (
          <div key={b.id} className="bid-row" data-testid={`bid-${b.id}`}>
            <span>
              <strong>{b.contractor}</strong> bid ${b.amount.toFixed(2)}
            </span>
            {job.status === 'OPEN' && (
              <button
                className="btn-small btn-danger"
                onClick={() => onWithdraw(job.id, b.id)}
                data-testid={`withdraw-${b.id}`}
              >
                Withdraw
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [jobs, setJobs] = useState([]);
  const [form, setForm] = useState({ title: '', startingPrice: '' });
  const [bidForms, setBidForms] = useState({});
  const [error, setError] = useState('');

  const fetchJobs = useCallback(async () => {
    setJobs(await api.getJobs());
  }, []);

  useEffect(() => {
    fetchJobs().catch((e) => setError(e.message));
  }, [fetchJobs]);

  async function handleCreateJob(e) {
    e.preventDefault();
    setError('');
    try {
      await api.createJob(form.title, form.startingPrice);
      setForm({ title: '', startingPrice: '' });
      await fetchJobs();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCloseJob(id) {
    setError('');
    try {
      await api.closeJob(id);
      await fetchJobs();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePlaceBid(jobId) {
    setError('');
    try {
      const bidData = bidForms[jobId] || {};
      await api.placeBid(jobId, bidData.contractor, bidData.amount);
      setBidForms((prev) => ({ ...prev, [jobId]: { contractor: '', amount: '' } }));
      await fetchJobs();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleWithdrawBid(jobId, bidId) {
    setError('');
    try {
      await api.withdrawBid(jobId, bidId);
    } catch (err) {
      setError(err.message);
    }
  }

  function updateBidForm(id, field, value) {
    setBidForms((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: value } }));
  }

  return (
    <div className="container">
      <h1>BidWin Platform</h1>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <form className="card" onSubmit={handleCreateJob} style={{ background: '#edf2f7' }}>
        <input
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          placeholder="Job Title"
          required
          style={{ width: '300px' }}
        />
        <input
          value={form.startingPrice}
          onChange={(e) => setForm({ ...form, startingPrice: e.target.value })}
          type="number"
          step="0.01"
          placeholder="Starting Price ($)"
          required
          style={{ width: '150px' }}
        />
        <button type="submit" data-testid="create-job-btn">
          Post Job
        </button>
      </form>

      {jobs.map((job) => (
        <JobCard
          key={job.id}
          job={job}
          bidValue={bidForms[job.id] || {}}
          onBidChange={updateBidForm}
          onClose={handleCloseJob}
          onBid={handlePlaceBid}
          onWithdraw={handleWithdrawBid}
        />
      ))}
    </div>
  );
}
