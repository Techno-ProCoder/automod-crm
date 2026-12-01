import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import { FaTrophy, FaClipboardList, FaCheckCircle, FaHourglassHalf, FaChartLine } from "react-icons/fa";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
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
      const response = await axios.get(`${API_URL}/tier2/performance/stats`, {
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
      const response = await axios.get(`${API_URL}/tier2/performance/jobs-for-evaluation`, {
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
        await axios.post(`${API_URL}/tier2/performance/submit-evaluation`, {
          job_id: selectedJob.id,
          staff_id: selectedJob.assigned_staff_id,
          evaluation_data: evaluationForm
        }, {
          headers: { Authorization: `Bearer ${token}` }
        });

        setSelectedJob(null);
        showSuccess("Success", "Evaluation submitted successfully!");
        fetchJobsForEvaluation(); // Refresh the jobs list
      } catch (err) {
        console.error('Error submitting evaluation:', err);
        showError("Error", err.response?.data?.message || 'Failed to submit evaluation');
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
    <CrmSkeleton name="tier2-performance" loading={loading} layout="tier2-performance">
    <div className="performance-container">
      <h2 className="title">Performance Dashboard</h2>

      <div className="kpi-cards">
        <div className="card blue">
          <FaHourglassHalf size={22} className="icon" />
          <div className="label">Average Job Time</div>
          <div className="value">{stats.avgJobTime}</div>
          <div className="subtext">Ideal: {stats.idealJobTime}</div>
        </div>
        <div className="card red">
          <FaClipboardList size={22} className="icon" />
          <div className="label">Re-Image Rate</div>
          <div className="value">{stats.reImageRate}</div>
          <div className="subtext">Lower is better</div>
        </div>
        <div className="card green">
          <FaCheckCircle size={22} className="icon" />
          <div className="label">Quality Score</div>
          <div className="value">{stats.qualityScore}</div>
          <div className="subtext">Overall performance</div>
        </div>
        <div className="card upsell">
          <FaChartLine size={22} className="icon" />
          <div className="label">Upsell (job billing)</div>
          <div className="value">
            {formatMoney(upsellMetrics.upsell_total_revenue)}
          </div>
          <div className="subtext">{upsellMetrics.upsell_total_lines} upsell line items</div>
        </div>
      </div>

      <div className="section section-upsell">
        <h3 className="section-title"><FaChartLine className="icon" /> Upsell performance</h3>
        <p style={{ fontSize: 13, color: '#555', marginTop: 0, marginBottom: 16, lineHeight: 1.5 }}>
          Revenue from services or additional charges marked <strong>Upsell</strong> on job billing. Breakdown by the user who saved the invoice.
        </p>
        <div className="upsell-summary-row">
          <div className="upsell-pill">
            <span className="upsell-pill-label">Total upsell revenue</span>
            <span className="upsell-pill-value">
              {formatMoney(upsellMetrics.upsell_total_revenue)}
            </span>
          </div>
          <div className="upsell-pill">
            <span className="upsell-pill-label">Upsell line items</span>
            <span className="upsell-pill-value">{upsellMetrics.upsell_total_lines}</span>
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
                  <td colSpan={3} style={{ textAlign: 'center', color: '#888', padding: '18px' }}>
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

      <div className="section">
        <h3 className="section-title"><FaTrophy className="icon" /> Top Performers</h3>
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

      <div className="section">
        <h3 className="section-title"><FaClipboardList className="icon" /> Job Evaluation</h3>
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
                        <button className="btn" onClick={() => handleEvaluate(job)}>Evaluate</button>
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
                <button type="button" className="btn secondary" onClick={() => setSelectedJob(null)}>Cancel</button>
                <button type="submit" className="btn primary">Submit Evaluation</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style>{`
        body {
          background-color: white;
          margin: 0;
          padding: 0;
          font-family: 'Segoe UI', sans-serif;
          color: #333;
        }
        
        .performance-container {
          padding: 20px;
          background: white;
          min-height: 100vh;
          color: #333;
        }
        
        .title {
          color: #1A1A1A;
          font-size: 18px;
          font-weight: 700;
          margin: 0 0 12px 0;
        }
        
        .kpi-cards {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
          gap: 20px;
          margin-bottom: 30px;
        }
        
        .card {
          background: white;
          border-radius: 12px;
          padding: 20px;
          box-shadow: 0 4px 10px rgba(0,0,0,0.08);
          display: flex;
          flex-direction: column;
          gap: 6px;
          border: 1px solid #e0e0e0;
        }
        
        .card .icon { 
          color: #FF7A00; 
          margin-bottom: 8px; 
        }
        
        .card.blue { border-left: 4px solid #FF7A00; }
        .card.red { border-left: 4px solid #e74c3c; }
        .card.green { border-left: 4px solid #28a745; }
        .card.upsell { border-left: 4px solid #f97316; }
        .card.upsell .icon { color: #ea580c; }

        .section-upsell {
          border-left: 4px solid #f97316;
        }

        .upsell-summary-row {
          display: flex;
          flex-wrap: wrap;
          gap: 12px;
          margin-bottom: 16px;
        }

        .upsell-pill {
          background: #fff7ed;
          border: 1px solid #fed7aa;
          border-radius: 10px;
          padding: 12px 16px;
          min-width: 180px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .upsell-pill-label {
          font-size: 11px;
          color: #9a3412;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }

        .upsell-pill-value {
          font-size: 18px;
          font-weight: 700;
          color: #7c2d12;
        }

        .upsell-table th {
          background: #fff7ed !important;
          color: #c2410c !important;
        }
        
        .label { 
          font-size: 14px; 
          color: #666; 
        }
        
        .value { 
          font-size: 24px; 
          font-weight: 600; 
          color: #2c3e50; 
        }
        
        .subtext { 
          font-size: 12px; 
          color: #888; 
        }
        
        .section {
          background: white;
          border-radius: 12px;
          padding: 20px;
          margin-bottom: 30px;
          box-shadow: 0 4px 10px rgba(0,0,0,0.08);
          border: 1px solid #e0e0e0;
        }
        
        .section-title {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 20px;
          font-weight: 600;
          margin-bottom: 20px;
          color: #FF7A00;
        }
        
        .table-container {
          overflow-x: auto;
        }
        
        table {
          width: 100%;
          border-collapse: collapse;
        }
        
        th, td {
          padding: 12px 15px;
          text-align: left;
          border-bottom: 1px solid #e9ecef;
          font-size: 14px;
        }
        
        th { 
          color: #FF7A00; 
          font-weight: 600; 
          background: #f8f9fa; 
        }
        
        td { 
          color: #333; 
        }
        
        .badge {
          padding: 4px 10px;
          border-radius: 12px;
          font-weight: 500;
          font-size: 13px;
        }
        
        .badge.success { 
          background: #d4edda; 
          color: #155724; 
        }
        
        .badge.warning { 
          background: #fff3cd; 
          color: #856404; 
        }
        
        .evaluated { 
          color: #28a745; 
          font-weight: 600; 
        }
        
        .pending { 
          color: #6c757d; 
        }
        
        .btn {
          padding: 8px 16px;
          border-radius: 6px;
          cursor: pointer;
          border: none;
          font-size: 14px;
          font-weight: 500;
          transition: all 0.3s ease;
        }
        
        .btn.primary { 
          background: #FF7A00; 
          color: white; 
        }
        
        .btn.secondary { 
          background: #6c757d; 
          color: white; 
        }
        
        .btn:hover { 
          opacity: 0.9; 
          transform: translateY(-2px);
        }
        
        .modal-overlay {
          position: fixed;
          top:0; 
          left:0; 
          right:0; 
          bottom:0;
          background: rgba(0,0,0,0.6);
          display:flex;
          align-items:center;
          justify-content:center;
          z-index:1000;
          padding: 20px;
          overflow-y: auto;
        }
        
        .modal {
          background: white;
          padding: 25px;
          border-radius: 12px;
          width: 90%;
          max-width: 1000px;
          box-shadow: 0 5px 25px rgba(0,0,0,0.3);
          border: 1px solid #e0e0e0;
          max-height: 90vh;
          overflow-y: auto;
        }
        
        .modal-title {
          color: #FF7A00;
          margin-bottom: 20px;
          font-size: 22px;
        }
        
        .evaluation-form {
          margin-bottom: 20px;
        }
        
        .form-header {
          display: flex;
          justify-content: space-between;
          margin-bottom: 20px;
          padding-bottom: 10px;
          border-bottom: 1px solid #e0e0e0;
          font-weight: 500;
        }
        
        .evaluation-category {
          margin-bottom: 25px;
        }
        
        .category-title {
          color: #FF7A00;
          margin-bottom: 15px;
          font-size: 18px;
          padding-bottom: 5px;
          border-bottom: 1px solid #e0e0e0;
        }
        
        .evaluation-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 15px;
        }
        
        .evaluation-table th {
          background-color: #f0f7ff;
          text-align: center;
          padding: 10px 5px;
          font-size: 12px;
        }
        
        .evaluation-table td {
          text-align: center;
          padding: 8px 5px;
        }
        
        .aspect-label {
          text-align: left;
          font-weight: 500;
          color: #333;
        }
        
        .comments-section {
          margin-top: 25px;
        }
        
        .form-group {
          margin-bottom: 15px;
        }
        
        .form-group label {
          display: block;
          margin-bottom: 8px;
          font-weight: 500;
          color: #FF7A00;
        }
        
        .form-group textarea {
          width: 100%;
          padding: 10px;
          border: 1px solid #ced4da;
          border-radius: 6px;
          font-family: inherit;
        }
        
        .actions {
          display: flex;
          justify-content: flex-end;
          gap: 10px;
          padding-top: 15px;
          border-top: 1px solid #e0e0e0;
        }
        
        /* Responsive styles */
        @media (max-width: 768px) {
          .performance-container {
            padding: 15px;
          }
          
          .kpi-cards {
            grid-template-columns: 1fr;
          }
          
          table {
            font-size: 12px;
          }
          
          th, td {
            padding: 8px 10px;
          }
          
          .modal {
            padding: 15px;
            width: 95%;
          }
          
          .evaluation-table {
            display: block;
            overflow-x: auto;
          }
          
          .evaluation-table th:nth-child(n+2),
          .evaluation-table td:nth-child(n+2) {
            min-width: 60px;
          }
          
          .form-header {
            flex-direction: column;
            gap: 10px;
          }
        }
        
        @media (max-width: 480px) {
          .title {
            font-size: 18px;
          }
          
          .section {
            padding: 15px;
          }
          
          .actions {
            flex-direction: column;
          }
          
          .actions .btn {
            width: 100%;
          }
        }
      `}</style>
    </div>
    </CrmSkeleton>
  );
}