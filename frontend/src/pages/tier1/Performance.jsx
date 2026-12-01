import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import { FaTrophy, FaClipboardList, FaCheckCircle, FaHourglassHalf, FaChartLine } from "react-icons/fa";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const EMPTY_UPSELL = {
  upsell_total_lines: 0,
  upsell_total_revenue: 0,
  upsell_by_staff: [],
};

function normalizeUpsellMetrics(raw) {
  if (!raw || typeof raw !== "object") return { ...EMPTY_UPSELL };
  return {
    upsell_total_lines: Number(raw.upsell_total_lines) || 0,
    upsell_total_revenue: Number(raw.upsell_total_revenue) || 0,
    upsell_by_staff: Array.isArray(raw.upsell_by_staff) ? raw.upsell_by_staff : [],
  };
}

export default function Performance() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [stats, setStats] = useState({
    avgJobTime: "0 mins",
    idealJobTime: "40 mins",
    reImageRate: "0%",
    qualityScore: "0%",
  });

  const [leaderboard, setLeaderboard] = useState([]);
  const [upsellMetrics, setUpsellMetrics] = useState(EMPTY_UPSELL);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedJob, setSelectedJob] = useState(null);
  const [evaluationForm, setEvaluationForm] = useState({
    workPerformance: 0,
    workQuality: 0,
    skills: 0,
    knowledge: 0,
    attendance: 0,
    punctuality: 0,
    consistency: 0,
    honesty: 0,
    initiative: 0,
    attitude: 0,
    creativity: 0,
    dependability: 0,
    productivity: 0,
    managerialSkills: 0,
    interpersonalSkills: 0,
    communicationSkills: 0,
    abilityToLead: 0,
    abilityToFollow: 0,
    abilityToWorkInGroups: 0,
    abilityToSetGoals: 0,
    abilityToFollowThrough: 0,
    abilityToMultitask: 0,
    abilityToWorkOnDeadline: 0,
    reviewerComments: "",
    employeeComments: ""
  });

  useEffect(() => {
    fetchPerformanceData();
    fetchJobsForEvaluation();
  }, []);

  const fetchPerformanceData = async (opts = {}) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('performance/stats'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        const { stats: performanceStats, leaderboard: leaderboardData, upsell_metrics: um } = response.data;
        setStats({
          avgJobTime: `${performanceStats.avg_job_time} mins`,
          idealJobTime: `${performanceStats.ideal_job_time} mins`,
          reImageRate: `${performanceStats.reimage_rate}%`,
          qualityScore: `${performanceStats.quality_score}%`,
        });
        setLeaderboard(leaderboardData);
        setUpsellMetrics(normalizeUpsellMetrics(um));
      }
    } catch (err) {
      console.error('Error fetching performance data:', err);
      setUpsellMetrics(EMPTY_UPSELL);
      setError(err.response?.data?.message || 'Failed to fetch performance data');
    }
  };

  const fetchJobsForEvaluation = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('performance/jobs-for-evaluation'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setJobs(response.data.jobs);
      }
    } catch (err) {
      console.error('Error fetching jobs for evaluation:', err);
      setError(err.response?.data?.message || 'Failed to fetch jobs for evaluation');
    } finally {
      setLoading(false);
    }
  };

  const handleEvaluate = (job) => {
    if (job.status === "completed") {
      setSelectedJob(job);
      setEvaluationForm(job.evaluation || {
        workPerformance: 0,
        workQuality: 0,
        skills: 0,
        knowledge: 0,
        attendance: 0,
        punctuality: 0,
        consistency: 0,
        honesty: 0,
        initiative: 0,
        attitude: 0,
        creativity: 0,
        dependability: 0,
        productivity: 0,
        managerialSkills: 0,
        interpersonalSkills: 0,
        communicationSkills: 0,
        abilityToLead: 0,
        abilityToFollow: 0,
        abilityToWorkInGroups: 0,
        abilityToSetGoals: 0,
        abilityToFollowThrough: 0,
        abilityToMultitask: 0,
        abilityToWorkOnDeadline: 0,
        reviewerComments: "",
        employeeComments: ""
      });
    }
  };

  const handleEvaluationSubmit = async (e) => {
    e.preventDefault();
    if (selectedJob) {
      try {
        const token = localStorage.getItem('accessToken');
        await axios.post(getApiUrl('performance/submit-evaluation'), {
          job_id: selectedJob.id,
          staff_id: selectedJob.assigned_staff_id,
          evaluation_data: evaluationForm
        }, {
          headers: { Authorization: `Bearer ${token}` }
        });


        setSelectedJob(null);
        showSuccess("Evaluation submitted successfully!");
        fetchJobsForEvaluation(); // Refresh the jobs list
      } catch (err) {
        console.error('Error submitting evaluation:', err);
        showError(err.response?.data?.message || 'Failed to submit evaluation');
      }
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setEvaluationForm(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const evaluationCategories = [
    {
      title: "Core Competencies", fields: [
        "workPerformance", "workQuality", "skills", "knowledge",
        "attendance", "punctuality", "consistency", "honesty"
      ]
    },
    {
      title: "Personal Attributes", fields: [
        "initiative", "attitude", "creativity", "dependability",
        "productivity"
      ]
    },
    {
      title: "Skills Assessment", fields: [
        "managerialSkills", "interpersonalSkills", "communicationSkills",
        "abilityToLead", "abilityToFollow", "abilityToWorkInGroups"
      ]
    },
    {
      title: "Performance Metrics", fields: [
        "abilityToSetGoals", "abilityToFollowThrough",
        "abilityToMultitask", "abilityToWorkOnDeadline"
      ]
    }
  ];

  const getFieldLabel = (fieldName) => {
    return fieldName
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, str => str.toUpperCase());
  };

  useLiveRefresh(fetchPerformanceData);

  if (error) {
    return (
      <div className="performance-container">
        <div style={{ textAlign: 'center', padding: '2rem', color: 'red' }}>
          <div>Error: {error}</div>
          <button onClick={() => { setError(null); fetchPerformanceData(); fetchJobsForEvaluation(); }}>
            Retry
          </button>
        </div>
      </div>
    );
  }


  return (
    <CrmSkeleton name="tier1-performance" loading={loading} layout="tier1-performance">
    <div className="performance-container">
      {/* Title Card */}
      <div className="title-card">
        <div className="title-content">
          <div className="title-icon">
            <FaTrophy size={18} />
          </div>
          <div className="title-text">
            <h2>Performance Dashboard</h2>
            <p>Staff performance metrics & evaluations</p>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="kpi-cards">
        <div className="kpi-card">
          <div className="kpi-icon">
            <FaHourglassHalf size={18} />
          </div>
          <div className="kpi-content">
            <div className="kpi-label">Average Job Time</div>
            <div className="kpi-value">{stats.avgJobTime}</div>
            <div className="kpi-subtext">Ideal: {stats.idealJobTime}</div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon">
            <FaClipboardList size={18} />
          </div>
          <div className="kpi-content">
            <div className="kpi-label">Re-Image Rate</div>
            <div className="kpi-value">{stats.reImageRate}</div>
            <div className="kpi-subtext">Lower is better</div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon">
            <FaCheckCircle size={18} />
          </div>
          <div className="kpi-content">
            <div className="kpi-label">Quality Score</div>
            <div className="kpi-value">{stats.qualityScore}</div>
            <div className="kpi-subtext">Overall performance</div>
          </div>
        </div>
        <div className="kpi-card kpi-card-upsell">
          <div className="kpi-icon kpi-icon-upsell">
            <FaChartLine size={18} />
          </div>
          <div className="kpi-content">
            <div className="kpi-label">Upsell (job billing)</div>
            <div className="kpi-value">
              {formatMoney(upsellMetrics.upsell_total_revenue)}
            </div>
            <div className="kpi-subtext">{upsellMetrics.upsell_total_lines} upsell line items</div>
          </div>
        </div>
      </div>

      <div className="section section-upsell">
        <h3 className="section-title">Upsell performance</h3>
        <p style={{ fontSize: 13, color: '#4B4B4B', marginTop: 0, marginBottom: 16, lineHeight: 1.5 }}>
          Revenue from services or additional charges marked <strong>Upsell</strong> on job billing. Totals match your date filters when the API supports them; breakdown is by the user who saved the invoice.
        </p>
        <div className="upsell-summary-row">
          <div className="upsell-summary-pill">
            <span className="upsell-summary-label">Total upsell revenue</span>
            <span className="upsell-summary-value">
              {formatMoney(upsellMetrics.upsell_total_revenue)}
            </span>
          </div>
          <div className="upsell-summary-pill">
            <span className="upsell-summary-label">Upsell line items</span>
            <span className="upsell-summary-value">{upsellMetrics.upsell_total_lines}</span>
          </div>
        </div>
        <div className="table-container">
          <table className="upsell-table">
            <thead>
              <tr>
                <th>Billing user</th>
                <th>Upsell lines</th>
                <th>Upsell revenue</th>
              </tr>
            </thead>
            <tbody>
              {upsellMetrics.upsell_by_staff.length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', color: '#6B7280', padding: '20px 16px' }}>
                    No upsell billing in this period yet. Mark services or additional expenses as upsell when completing job billing.
                  </td>
                </tr>
              ) : (
                upsellMetrics.upsell_by_staff.map((row) => (
                  <tr key={String(row.user_id)}>
                    <td>{row.name || '—'}</td>
                    <td>{row.upsell_count ?? 0}</td>
                    <td>{formatMoney(row.upsell_revenue || 0)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Top Performers Table */}
      <div className="section">
        <h3 className="section-title">Top Performers</h3>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Employee ID</th>
                <th>Name</th>
                <th>Jobs Completed</th>
                <th>Quality Score</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((emp) => (
                <tr key={emp.id}>
                  <td>{emp.id}</td>
                  <td>{emp.name}</td>
                  <td>{emp.jobs}</td>
                  <td>
                    <span className={`badge ${parseInt(emp.quality) >= 94 ? "success" : "warning"}`}>
                      {emp.quality}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Job Evaluation Table */}
      <div className="section">
        <h3 className="section-title">Job Evaluation</h3>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>Job ID</th>
                <th>Title</th>
                <th>Employee</th>
                <th>Status</th>
                <th>Evaluation</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>{job.id}</td>
                  <td>{job.title}</td>
                  <td>{leaderboard.find(e => e.id === job.employee)?.name || job.employee}</td>
                  <td>
                    <span className={`badge ${job.status === "completed" ? "success" : "warning"}`}>
                      {job.status}
                    </span>
                  </td>
                  <td>
                    {job.status === "completed" ? (
                      job.evaluation ? (
                        <span className="evaluated">Evaluated</span>
                      ) : (
                        <button className="btn-evaluate" onClick={() => handleEvaluate(job)}>Evaluate</button>
                      )
                    ) : (
                      <span className="pending">Pending</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Evaluation Modal */}
      {selectedJob && (
        <div className="modal-overlay">
          <div className="modal evaluation-modal">
            <h3 className="modal-title">Evaluate Job: {selectedJob.title}</h3>
            <form onSubmit={handleEvaluationSubmit}>
              <div className="evaluation-form">
                <div className="form-header">
                  <span>Employee: {leaderboard.find(e => e.id === selectedJob.employee)?.name || selectedJob.employee}</span>
                  <span>Date: {new Date().toLocaleDateString()}</span>
                </div>

                {evaluationCategories.map((category, index) => (
                  <div key={index} className="evaluation-category">
                    <h4 className="category-title">{category.title}</h4>
                    <table className="evaluation-table">
                      <thead>
                        <tr>
                          <th>Aspect</th>
                          <th>Poor</th>
                          <th>Below Avg</th>
                          <th>Average</th>
                          <th>Good</th>
                          <th>Excellent</th>
                        </tr>
                      </thead>
                      <tbody>
                        {category.fields.map((field) => (
                          <tr key={field}>
                            <td className="aspect-label">{getFieldLabel(field)}</td>
                            {[1, 2, 3, 4, 5].map((value) => (
                              <td key={value}>
                                <input
                                  type="radio"
                                  name={field}
                                  value={value}
                                  checked={parseInt(evaluationForm[field]) === value}
                                  onChange={handleInputChange}
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}

                <div className="comments-section">
                  <div className="form-group">
                    <label>Reviewer Comments:</label>
                    <textarea
                      name="reviewerComments"
                      value={evaluationForm.reviewerComments}
                      onChange={handleInputChange}
                      rows="3"
                    />
                  </div>
                  <div className="form-group">
                    <label>Employee Comments:</label>
                    <textarea
                      name="employeeComments"
                      value={evaluationForm.employeeComments}
                      onChange={handleInputChange}
                      rows="3"
                    />
                  </div>
                </div>
              </div>
              <div className="actions">
                <button type="button" className="btn-secondary" onClick={() => setSelectedJob(null)}>Cancel</button>
                <button type="submit" className="btn-primary">Submit Evaluation</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style>{`
        /* Global Styles */
        body {
          background-color: #FFFFFF;
          margin: 0;
          padding: 0;
          font-family: 'Segoe UI', sans-serif;
          color: #1A1A1A;
        }
        
        .performance-container {
          padding: 16px;
          background: #F9F9F9;
          min-height: 100vh;
        }
        
        /* Title Card */
        .title-card {
          background: white;
          border: 1px solid #E5E5E5;
          border-radius: 14px;
          padding: 16px;
          margin-bottom: 20px;
        }
        
        .title-content {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        
        .title-icon {
          background: #FFF3E6;
          color: #FF7A00;
          width: 40px;
          height: 40px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        
        .title-text h2 {
          font-size: 18px;
          font-weight: 700;
          color: #1A1A1A;
          margin: 0;
        }
        
        .title-text p {
          font-size: 11px;
          font-weight: 500;
          color: #4B4B4B;
          margin: 2px 0 0 0;
        }
        
        /* KPI Cards */
        .kpi-cards {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 16px;
          margin-bottom: 24px;
        }
        
        .kpi-card {
          background: white;
          border: 1px solid #E5E5E5;
          border-left: 4px solid #FF7A00;
          border-radius: 12px;
          padding: 16px;
          display: flex;
          align-items: center;
          gap: 12px;
          transition: all 0.3s ease;
        }
        
        .kpi-card:hover {
          box-shadow: 0 4px 12px rgba(0,0,0,0.08);
        }

        .kpi-card-upsell {
          border-left-color: #059669;
        }

        .kpi-icon-upsell {
          background: #ecfdf5;
          color: #059669;
        }
        
        .kpi-icon {
          background: #FFF3E6;
          color: #FF7A00;
          width: 40px;
          height: 40px;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        
        .kpi-content {
          flex: 1;
        }
        
        .kpi-label {
          font-size: 13px;
          color: #4B4B4B;
          margin-bottom: 4px;
        }
        
        .kpi-value {
          font-size: 20px;
          font-weight: 600;
          color: #1A1A1A;
          margin-bottom: 2px;
        }
        
        .kpi-subtext {
          font-size: 12px;
          color: #4B4B4B;
        }
        
        /* Sections */
        .section {
          background: white;
          border: 1px solid #E5E5E5;
          border-radius: 12px;
          padding: 20px;
          margin-bottom: 24px;
        }

        .section-upsell {
          border-left: 4px solid #059669;
        }

        .upsell-summary-row {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
          margin-bottom: 16px;
        }

        .upsell-summary-pill {
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          border-radius: 10px;
          padding: 12px 16px;
          min-width: 180px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .upsell-summary-label {
          font-size: 12px;
          color: #166534;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.02em;
        }

        .upsell-summary-value {
          font-size: 18px;
          font-weight: 700;
          color: #14532d;
        }

        .upsell-table th {
          background: #ecfdf5;
          color: #047857;
        }
        
        .section-title {
          font-size: 18px;
          font-weight: 600;
          color: #1A1A1A;
          margin-bottom: 16px;
          padding-bottom: 12px;
          border-bottom: 1px solid #E5E5E5;
        }
        
        /* Tables */
        .table-container {
          overflow-x: auto;
        }
        
        table {
          width: 100%;
          border-collapse: collapse;
        }
        
        th {
          background: #FFF3E6;
          color: #FF7A00;
          font-weight: 600;
          font-size: 13px;
          padding: 14px 16px;
          text-align: left;
          border-bottom: 1px solid #E5E5E5;
        }
        
        td {
          padding: 14px 16px;
          font-size: 14px;
          color: #1A1A1A;
          border-bottom: 1px solid #E5E5E5;
        }
        
        tr:hover {
          background: #F9F9F9;
        }
        
        /* Badges */
        .badge {
          padding: 6px 12px;
          border-radius: 8px;
          font-weight: 500;
          font-size: 12px;
        }
        
        .badge.success {
          background: #E8F8ED;
          color: #1F8A46;
        }
        
        .badge.warning {
          background: #FFF4DB;
          color: #A66B00;
        }
        
        /* Buttons */
        .btn-evaluate {
          background: #FF7A00;
          color: white;
          border: none;
          padding: 8px 16px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
          transition: background 0.3s ease;
        }
        
        .btn-evaluate:hover {
          background: #E56B00;
        }
        
        .evaluated {
          color: #FF7A00;
          font-weight: 600;
          font-size: 13px;
        }
        
        .pending {
          color: #4B4B4B;
          font-size: 13px;
        }
        
        /* Modal */
        .modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0,0,0,0.6);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          padding: 20px;
        }
        
        .modal {
          background: white;
          border: 1px solid #E5E5E5;
          border-radius: 14px;
          padding: 22px;
          width: 90%;
          max-width: 1000px;
          max-height: 85vh;
          overflow-y: auto;
          box-shadow: 0 8px 32px rgba(0,0,0,0.12);
        }
        
        .modal-title {
          color: #FF7A00;
          font-size: 20px;
          font-weight: 600;
          margin-bottom: 20px;
          padding-bottom: 16px;
          border-bottom: 1px solid #E5E5E5;
        }
        
        /* Evaluation Form */
        .form-header {
          display: flex;
          justify-content: space-between;
          margin-bottom: 20px;
          padding-bottom: 16px;
          border-bottom: 1px solid #E5E5E5;
          font-weight: 500;
          font-size: 14px;
        }
        
        .evaluation-category {
          margin-bottom: 24px;
        }
        
        .category-title {
          color: #FF7A00;
          font-size: 16px;
          font-weight: 600;
          margin-bottom: 16px;
          padding-bottom: 8px;
          border-bottom: 1px solid #E5E5E5;
        }
        
        .evaluation-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 16px;
        }
        
        .evaluation-table th {
          background: #FFF3E6;
          color: #FF7A00;
          text-align: center;
          padding: 12px 8px;
          font-size: 12px;
          font-weight: 600;
        }
        
        .evaluation-table td {
          text-align: center;
          padding: 10px 8px;
          border-bottom: 1px solid #E5E5E5;
        }
        
        .aspect-label {
          text-align: left;
          font-weight: 500;
          color: #1A1A1A;
          font-size: 13px;
        }
        
        /* Comments Section */
        .comments-section {
          margin-top: 24px;
        }
        
        .form-group {
          margin-bottom: 16px;
        }
        
        .form-group label {
          display: block;
          margin-bottom: 8px;
          font-weight: 500;
          color: #1A1A1A;
          font-size: 14px;
        }
        
        .form-group textarea {
          width: 100%;
          padding: 12px;
          border: 1px solid #E5E5E5;
          border-radius: 8px;
          font-family: inherit;
          font-size: 14px;
          background: white;
          resize: vertical;
        }
        
        /* Modal Actions */
        .actions {
          display: flex;
          justify-content: flex-end;
          gap: 12px;
          padding-top: 20px;
          border-top: 1px solid #E5E5E5;
        }
        
        .btn-primary {
          background: #FF7A00;
          color: white;
          border: none;
          padding: 10px 20px;
          border-radius: 8px;
          font-size: 14px;
          font-weight: 500;
          cursor: pointer;
          transition: background 0.3s ease;
        }
        
        .btn-primary:hover {
          background: #E56B00;
        }
        
        .btn-secondary {
          background: #F9F9F9;
          color: #4B4B4B;
          border: 1px solid #E5E5E5;
          padding: 10px 20px;
          border-radius: 8px;
          font-size: 14px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.3s ease;
        }
        
        .btn-secondary:hover {
          background: #E5E5E5;
        }
        
        /* Invisible Scrollbars */
        ::-webkit-scrollbar { 
          width: 0; 
          height: 0; 
        }
        
        ::-webkit-scrollbar-track { 
          background: transparent; 
        }
        
        ::-webkit-scrollbar-thumb { 
          background: transparent; 
        }
        
        /* Responsive Styles */
        @media (max-width: 768px) {
          .performance-container {
            padding: 12px;
          }
          
          .kpi-cards {
            grid-template-columns: 1fr;
          }
          
          .section {
            padding: 16px;
          }
          
          th, td {
            padding: 12px 14px;
            font-size: 13px;
          }
          
          .modal {
            padding: 16px;
            width: 95%;
          }
          
          .form-header {
            flex-direction: column;
            gap: 8px;
          }
          
          .evaluation-table {
            display: block;
            overflow-x: auto;
          }
          
          .evaluation-table th:nth-child(n+2),
          .evaluation-table td:nth-child(n+2) {
            min-width: 60px;
          }
        }
        
        @media (max-width: 480px) {
          .title-card {
            padding: 14px;
          }
          
          .title-text h2 {
            font-size: 18px;
          }
          
          .kpi-card {
            padding: 14px;
          }
          
          .section {
            padding: 14px;
          }
          
          .actions {
            flex-direction: column;
          }
          
          .actions .btn-primary,
          .actions .btn-secondary {
            width: 100%;
          }
        }
      `}</style>
    </div>
    </CrmSkeleton>
  );
}