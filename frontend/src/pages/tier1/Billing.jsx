import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import {
  FiDollarSign, FiFileText, FiClock, FiCheckCircle,
  FiAlertCircle, FiSearch, FiRefreshCw, FiX, FiRotateCcw, FiFilter, FiChevronDown, FiDownload, FiCalendar, FiTrendingDown
} from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";
import { jobBillingAPI, refundsAPI, cashReconciliationAPI, cashCollectionAPI } from "../../services/api";
import axios from "axios";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import ModalHeader from "../../components/shared/ModalHeader";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import BillingExpensesTab from "../../components/billing/BillingExpensesTab";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function Billing() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [activeTab, setActiveTab] = useState('invoices'); // 'invoices', 'pending', 'due', 'refunds', 'expenses', 'reconciliation-logs', 'cash-collection'
  useTabFromUrl(setActiveTab, ["invoices", "pending", "due", "refunds", "expenses", "reconciliation-logs", "cash-collection"]);
  const [expensesRemountKey, setExpensesRemountKey] = useState(0);

  // Invoices state
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState('all');

  // Pending Payments state
  const [pendingPayments, setPendingPayments] = useState([]);
  const [loadingPending, setLoadingPending] = useState(false);

  // Refunds state
  const [refunds, setRefunds] = useState([]);
  const [refundStats, setRefundStats] = useState(null);
  const [loadingRefunds, setLoadingRefunds] = useState(false);
  const [refundSearch, setRefundSearch] = useState("");

  // Payment Modal state
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedJobForPayment, setSelectedJobForPayment] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('paid'); // 'paid' or 'due'
  const [dueDate, setDueDate] = useState('');
  const [processingPayment, setProcessingPayment] = useState(false);

  // Refund Modal state
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [selectedInvoiceForRefund, setSelectedInvoiceForRefund] = useState(null);
  const [refundInfo, setRefundInfo] = useState(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [refundReason, setRefundReason] = useState('');
  const [processingRefund, setProcessingRefund] = useState(false);
  const [loadingRefundInfo, setLoadingRefundInfo] = useState(false);

  // Confirmation Modal state
  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "danger"
  });

  // Cash Reconciliation state
  const [showReconciliationModal, setShowReconciliationModal] = useState(false);
  const [cashReconciliationDate, setCashReconciliationDate] = useState(new Date().toISOString().split('T')[0]);
  const [cashReconciliationLocationId, setCashReconciliationLocationId] = useState('');
  const [cashCollected, setCashCollected] = useState('');
  const [cashFromInvoices, setCashFromInvoices] = useState(0);
  const [cashReconciliationNotes, setCashReconciliationNotes] = useState('');
  const [loadingCashReconciliation, setLoadingCashReconciliation] = useState(false);
  const [submittingCashReconciliation, setSubmittingCashReconciliation] = useState(false);
  const [cashReconciliationData, setCashReconciliationData] = useState(null);
  const [locations, setLocations] = useState([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  
  // Reconciliation Logs state
  const [reconciliationLogs, setReconciliationLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Cash Collection (Skim) state
  const [cashCollectionEntries, setCashCollectionEntries] = useState([]);
  const [loadingCashCollection, setLoadingCashCollection] = useState(false);
  const [showCashCollectionModal, setShowCashCollectionModal] = useState(false);
  const [cashCollectionDate, setCashCollectionDate] = useState(new Date().toISOString().split('T')[0]);
  const [cashCollectionLocationId, setCashCollectionLocationId] = useState('');
  const [cashAmount, setCashAmount] = useState('');
  const [skimmedAmount, setSkimmedAmount] = useState('');
  const [cashCollectionNotes, setCashCollectionNotes] = useState('');
  const [submittingCashCollection, setSubmittingCashCollection] = useState(false);
  const [existingCashCollectionEntry, setExistingCashCollectionEntry] = useState(null);
  const [loadingCashAmount, setLoadingCashAmount] = useState(false);

  useEffect(() => {
    if (activeTab === 'invoices') {
      fetchInvoices();
      fetchStats();
    } else if (activeTab === 'pending' || activeTab === 'due') {
      fetchPendingPayments();
    } else if (activeTab === 'refunds') {
      fetchRefunds();
      fetchRefundStats();
    } else if (activeTab === 'reconciliation-logs') {
      fetchReconciliationLogs();
    } else if (activeTab === 'cash-collection') {
      fetchCashCollectionEntries();
    } else if (activeTab === 'expenses') {
      fetchLocations();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, filterStatus, cashReconciliationDate]);

  const fetchInvoices = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const params = new URLSearchParams();
      if (filterStatus !== 'all') params.append('status', filterStatus);

      const response = await axios.get(
        getApiUrl(`invoices?${params.toString()}`),
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        // Invoices now come with payments, totalPaid, and balanceDue from backend
        setInvoices(response.data.invoices);
      }
      setLoading(false);
    } catch (err) {
      console.error('Error fetching invoices:', err);
      setLoading(false);
    }
  };

  const fetchStats = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('invoices/stats'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setStats(response.data.stats);
      }
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  };

  const fetchPendingPayments = async () => {
    try {
      setLoadingPending(true);
      const response = await jobBillingAPI.getPendingPayments();
      if (response.success) {
        setPendingPayments(response.pendingPayments || []);
      }
      setLoadingPending(false);
    } catch (err) {
      console.error('Error fetching pending payments:', err);
      setLoadingPending(false);
    }
  };

  const fetchRefunds = async () => {
    try {
      setLoadingRefunds(true);
      const response = await refundsAPI.getRefundedJobs({ limit: 100 });
      if (response.success) {
        setRefunds(response.refunds || []);
      }
    } catch (err) {
      console.error('Error fetching refunds:', err);
    } finally {
      setLoadingRefunds(false);
    }
  };

  const fetchRefundStats = async () => {
    try {
      const response = await refundsAPI.getRefundStats();
      if (response.success) {
        setRefundStats(response.stats);
      }
    } catch (err) {
      console.error('Error fetching refund stats:', err);
    }
  };

  const openPaymentModal = (jobWithInvoice) => {
    setSelectedJobForPayment(jobWithInvoice);
    setPaymentAmount(jobWithInvoice.balanceDue?.toString() || '0');
    setPaymentMethod('cash');
    setPaymentNotes('');
    setShowPaymentModal(true);
  };

  const handleCompletePayment = async (e) => {
    e.preventDefault();

    // Validate due date if payment status is 'due'
    if (paymentStatus === 'due' && !dueDate) {
      showError("Validation Error", 'Please select a due date for the payment');
      return;
    }

    // For 'paid' status, validate amount
    if (paymentStatus === 'paid' && (!paymentAmount || parseFloat(paymentAmount) <= 0)) {
      showError("Validation Error", 'Please enter a valid payment amount');
      return;
    }

    try {
      setProcessingPayment(true);
      const response = await jobBillingAPI.completePayment(
        selectedJobForPayment.jobs?.id || selectedJobForPayment.job_id,
        {
          amount: parseFloat(paymentAmount) || 0,
          payment_method: paymentMethod,
          notes: paymentNotes,
          payment_status: paymentStatus,
          due_date: paymentStatus === 'due' ? dueDate : null
        }
      );

      if (response.success) {
        showSuccess("Success", response.message || 'Payment completed successfully');
        setShowPaymentModal(false);
        setPaymentAmount('');
        setPaymentMethod('cash');
        setPaymentNotes('');
        setPaymentStatus('paid');
        setDueDate('');
        setSelectedJobForPayment(null);
        // Refresh the data
        if (activeTab === 'pending' || activeTab === 'due') {
          fetchPendingPayments();
        } else {
          fetchInvoices();
        }
      }
    } catch (err) {
      console.error('Error completing payment:', err);
      showError("Error", err.response?.data?.message || 'Failed to complete payment');
    } finally {
      setProcessingPayment(false);
    }
  };

  const openRefundModal = async (invoice) => {
    if (!invoice.job_id && !invoice.jobs?.id) {
      showError("Error", 'This invoice is not associated with a job');
      return;
    }

    setSelectedInvoiceForRefund(invoice);
    setLoadingRefundInfo(true);
    setShowRefundModal(true);

    try {
      const jobId = invoice.jobs?.id || invoice.job_id;
      const response = await refundsAPI.getJobBillingForRefund(jobId);

      if (response.success) {
        setRefundInfo(response.billing);
        // Set default refund amount to refundable amount
        setRefundAmount(response.billing.refundable_amount?.toString() || '0');
      }
    } catch (err) {
      console.error('Error fetching refund info:', err);
      showError("Error", 'Failed to load refund information');
      setShowRefundModal(false);
    } finally {
      setLoadingRefundInfo(false);
    }
  };

  const handleProcessRefund = async (e) => {
    e.preventDefault();

    if (!selectedInvoiceForRefund || !refundAmount || parseFloat(refundAmount) <= 0) {
      showError("Validation Error", 'Please enter a valid refund amount');
      return;
    }

    if (!refundReason.trim()) {
      showError("Validation Error", 'Please provide a reason for the refund');
      return;
    }

    const jobId = selectedInvoiceForRefund.jobs?.id || selectedInvoiceForRefund.job_id;
    const refundAmountNum = parseFloat(refundAmount);
    const refundableAmount = refundInfo?.refundable_amount || 0;

    if (refundAmountNum > refundableAmount) {
      showError("Validation Error", `Refund amount cannot exceed refundable amount (${formatMoney(refundableAmount)})`);
      return;
    }

    setConfirmationModal({
      isOpen: true,
      title: "Confirm Refund",
      message: `Are you sure you want to process a refund of ${formatMoney(refundAmountNum)}?`,
      type: "danger",
      onConfirm: async () => {
        try {
          setProcessingRefund(true);
          const response = await refundsAPI.processRefund(jobId, {
            refund_amount: refundAmountNum,
            refund_reason: refundReason,
            refund_method: refundMethod
          });

          if (response.success) {
            showSuccess("Success", 'Refund processed successfully');
            setShowRefundModal(false);
            // Reset form
            setRefundAmount('');
            setRefundReason('');
            setRefundMethod('cash');
            setRefundInfo(null);
            // Refresh the data
            fetchInvoices();
            fetchRefunds();
            fetchRefundStats();
          }
        } catch (err) {
          console.error('Error processing refund:', err);
          showError("Error", err.response?.data?.message || 'Failed to process refund');
        } finally {
          setProcessingRefund(false);
          setConfirmationModal(prev => ({ ...prev, isOpen: false }));
        }
      }
    });
  };

  // Download invoice PDF
  const handleDownloadInvoicePdf = async (jobId, invoiceNumber) => {
    if (!jobId) return;

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/invoice-pdf/job/${jobId}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${invoiceNumber || `INV-${String(jobId).padStart(6, '0')}`}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      showSuccess("Success", "Invoice PDF downloaded successfully");
    } catch (err) {
      console.error("Error downloading invoice PDF:", err);
      showError("Error", err.response?.data?.message || "Failed to download invoice PDF");
    }
  };

  // Download refund receipt PDF
  const handleDownloadRefundPdf = async (jobId) => {
    if (!jobId) return;

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/invoice-pdf/refund/${jobId}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `REF-${String(jobId).padStart(6, '0')}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      showSuccess("Success", "Refund receipt PDF downloaded successfully");
    } catch (err) {
      console.error("Error downloading refund PDF:", err);
      showError("Error", err.response?.data?.message || "Failed to download refund receipt PDF");
    }
  };

  // Fetch locations
  const fetchLocations = async () => {
    try {
      setLoadingLocations(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('locations'), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) {
        setLocations(response.data.locations || []);
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
      showError("Error", 'Failed to fetch locations');
    } finally {
      setLoadingLocations(false);
    }
  };

  // Fetch cash reconciliation data
  const fetchCashReconciliation = async () => {
    if (!cashReconciliationDate || !cashReconciliationLocationId) {
      showError("Validation Error", 'Please select both date and location');
      return;
    }
    
    try {
      setLoadingCashReconciliation(true);
      const response = await cashReconciliationAPI.getDailyCashTotal(cashReconciliationDate, cashReconciliationLocationId);
      
      if (response.success) {
        setCashFromInvoices(response.totalCash || 0);
        setCashReconciliationData(response);
      }
    } catch (err) {
      console.error('Error fetching cash reconciliation:', err);
      showError("Error", err.response?.data?.message || 'Failed to fetch cash reconciliation data');
    } finally {
      setLoadingCashReconciliation(false);
    }
  };

  // Submit cash reconciliation
  const handleSubmitCashReconciliation = async (e) => {
    e.preventDefault();

    if (!cashReconciliationDate) {
      showError("Validation Error", 'Please select a date');
      return;
    }

    if (!cashReconciliationLocationId) {
      showError("Validation Error", 'Please select a location');
      return;
    }

    if (!cashCollected || parseFloat(cashCollected) < 0) {
      showError("Validation Error", 'Please enter a valid cash collected amount');
      return;
    }

    try {
      setSubmittingCashReconciliation(true);
      const response = await cashReconciliationAPI.submitCashReconciliation({
        date: cashReconciliationDate,
        location_id: cashReconciliationLocationId,
        cash_collected: parseFloat(cashCollected),
        notes: cashReconciliationNotes
      });

      if (response.success) {
        showSuccess("Success", response.message || 'Cash reconciliation submitted successfully');
        setCashReconciliationData(response.reconciliation);
        
        // If there's a discrepancy > ₹10, the notification will be triggered automatically
        if (response.reconciliation.has_discrepancy) {
          showError("Discrepancy Alert", `Cash discrepancy detected: ${formatMoney(Math.abs(response.reconciliation.discrepancy))}. A notification has been sent to Tier 1 and Tier 2 users.`);
        }
        
        // Reset form and close modal
        setCashCollected('');
        setCashReconciliationLocationId('');
        setCashReconciliationNotes('');
        setCashReconciliationData(null);
        setShowReconciliationModal(false);
        
        // Refresh logs if on that tab
        if (activeTab === 'reconciliation-logs') {
          fetchReconciliationLogs();
        }
      }
    } catch (err) {
      console.error('Error submitting cash reconciliation:', err);
      showError("Error", err.response?.data?.message || 'Failed to submit cash reconciliation');
    } finally {
      setSubmittingCashReconciliation(false);
    }
  };

  // Fetch reconciliation logs
  const fetchReconciliationLogs = async () => {
    try {
      setLoadingLogs(true);
      const response = await cashReconciliationAPI.getReconciliationLogs({ limit: 100 });
      
      if (response.success) {
        setReconciliationLogs(response.logs || []);
      }
    } catch (err) {
      console.error('Error fetching reconciliation logs:', err);
      showError("Error", err.response?.data?.message || 'Failed to fetch reconciliation logs');
    } finally {
      setLoadingLogs(false);
    }
  };

  // Open reconciliation modal
  const openReconciliationModal = () => {
    setCashReconciliationDate(new Date().toISOString().split('T')[0]);
    setCashReconciliationLocationId('');
    setCashCollected('');
    setCashReconciliationNotes('');
    setCashFromInvoices(0);
    setCashReconciliationData(null);
    fetchLocations();
    setShowReconciliationModal(true);
  };

  // Fetch cash collection entries
  const fetchCashCollectionEntries = async () => {
    try {
      setLoadingCashCollection(true);
      const response = await cashCollectionAPI.getCashCollectionEntries({ limit: 100 });
      
      if (response.success) {
        setCashCollectionEntries(response.entries || []);
      }
    } catch (err) {
      console.error('Error fetching cash collection entries:', err);
      showError("Error", err.response?.data?.message || 'Failed to fetch cash collection entries');
    } finally {
      setLoadingCashCollection(false);
    }
  };

  // Open cash collection modal
  const openCashCollectionModal = async () => {
    setCashCollectionDate(new Date().toISOString().split('T')[0]);
    setCashCollectionLocationId('');
    setCashAmount('');
    setSkimmedAmount('');
    setCashCollectionNotes('');
    setExistingCashCollectionEntry(null);
    await fetchLocations();
    setShowCashCollectionModal(true);
  };

  // Fetch cash amount from cash payments
  const fetchCashAmountFromPayments = async () => {
    if (!cashCollectionDate || !cashCollectionLocationId) {
      return;
    }

    try {
      setLoadingCashAmount(true);
      const response = await cashReconciliationAPI.getDailyCashTotal(cashCollectionDate, cashCollectionLocationId);
      
      if (response.success) {
        const totalCash = response.totalCash || 0;
        setCashAmount(totalCash.toString());
      }
    } catch (err) {
      console.error('Error fetching cash amount:', err);
      showError("Error", err.response?.data?.message || 'Failed to fetch cash amount from payments');
    } finally {
      setLoadingCashAmount(false);
    }
  };

  // Check for existing entry when date/location changes
  const checkExistingCashCollectionEntry = async () => {
    if (!cashCollectionDate || !cashCollectionLocationId) {
      setExistingCashCollectionEntry(null);
      return;
    }

    try {
      const response = await cashCollectionAPI.getCashCollectionByDate(cashCollectionDate, cashCollectionLocationId);
      if (response.success && response.exists) {
        setExistingCashCollectionEntry(response.entry);
        setCashAmount(response.entry.cash_amount?.toString() || '');
        setSkimmedAmount(response.entry.skimmed_amount?.toString() || '');
        setCashCollectionNotes(response.entry.notes || '');
      } else {
        setExistingCashCollectionEntry(null);
        // Auto-fetch cash amount if no existing entry
        await fetchCashAmountFromPayments();
        setSkimmedAmount('');
        setCashCollectionNotes('');
      }
    } catch (err) {
      console.error('Error checking existing entry:', err);
      setExistingCashCollectionEntry(null);
    }
  };

  // Submit cash collection entry
  const handleSubmitCashCollection = async (e) => {
    e.preventDefault();

    if (!cashCollectionDate || !cashCollectionLocationId) {
      showError("Validation Error", 'Please select both date and location');
      return;
    }

    const cashAmt = parseFloat(cashAmount);
    const skimmedAmt = parseFloat(skimmedAmount);

    if (isNaN(cashAmt) || cashAmt < 0 || isNaN(skimmedAmt) || skimmedAmt < 0) {
      showError("Validation Error", 'Please enter valid amounts');
      return;
    }

    if (cashAmt < 10000) {
      showError("Validation Error", 'Cash collection entry is only required when cash amount exceeds $10,000');
      return;
    }

    try {
      setSubmittingCashCollection(true);
      const response = await cashCollectionAPI.submitCashCollection({
        date: cashCollectionDate,
        location_id: cashCollectionLocationId,
        cash_amount: cashAmt,
        skimmed_amount: skimmedAmt,
        notes: cashCollectionNotes
      });

      if (response.success) {
        showSuccess("Success", response.message || 'Cash collection entry submitted successfully');
        setShowCashCollectionModal(false);
        setCashAmount('');
        setSkimmedAmount('');
        setCashCollectionLocationId('');
        setCashCollectionNotes('');
        setExistingCashCollectionEntry(null);
        fetchCashCollectionEntries();
      }
    } catch (err) {
      console.error('Error submitting cash collection:', err);
      showError("Error", err.response?.data?.message || 'Failed to submit cash collection entry');
    } finally {
      setSubmittingCashCollection(false);
    }
  };

  const getStatusBadge = (status, dueDate = null) => {
    const statusConfig = {
      draft: { bg: "#FFF4E8", text: "#FF7A00", label: 'Draft' },
      pending: { bg: "#FFF4E8", text: "#FF7A00", label: 'Pending' },
      due: { bg: "#F5F3FF", text: "#8B5CF6", label: 'Due' },
      partial: { bg: "#DBEAFE", text: "#1E40AF", label: 'Partial' },
      paid: { bg: "#D1FAE5", text: "#065F46", label: 'Paid' },
      refunded: { bg: "#FEE2E2", text: "#991B1B", label: 'Refunded' },
      overdue: { bg: "#FEE2E2", text: "#991B1B", label: 'Overdue' },
      cancelled: { bg: "#F3F4F6", text: "#6B7280", label: 'Cancelled' }
    };

    const config = (status === 'pending' && dueDate) ? statusConfig.due : (statusConfig[status] || statusConfig.pending);

    return (
      <span style={{
        padding: '4px 10px',
        borderRadius: '12px',
        fontSize: '11px',
        fontWeight: '700',
        backgroundColor: config.bg,
        color: config.text,
        textTransform: 'uppercase'
      }}>
        {config.label}
      </span>
    );
  };

  const filteredInvoices = invoices.filter(invoice => {
    if (!search.trim()) return true;
    const query = search.toLowerCase();
    return (
      (invoice.jobs?.job_code || '').toLowerCase().includes(query) ||
      (invoice.customers?.name || '').toLowerCase().includes(query) ||
      (invoice.customers?.phone || '').toLowerCase().includes(query)
    );
  });

  const filteredRefunds = refunds.filter(refund => {
    if (!refundSearch.trim()) return true;
    const query = refundSearch.toLowerCase();
    return (
      (refund.jobs?.job_code || '').toLowerCase().includes(query) ||
      (refund.jobs?.customer_name || '').toLowerCase().includes(query) ||
      (refund.jobs?.vehicle || '').toLowerCase().includes(query)
    );
  });

  const displayStats = stats || {
    total: invoices.length,
    pending: invoices.filter(i => i.status === 'pending' || i.status === 'partial').length,
    paid: invoices.filter(i => i.status === 'paid').length,
    total_revenue: invoices.reduce((sum, i) => sum + (parseFloat(i.total) || 0), 0),
    total_paid: invoices.reduce((sum, i) => sum + (i.totalPaid || 0), 0),
    total_pending: invoices.reduce((sum, i) => sum + (i.balanceDue || 0), 0)
  };

  const displayRefundStats = refundStats || {
    total_refunds: refunds.length,
    total_refund_amount: refunds.reduce((sum, r) => sum + (parseFloat(r.refund_amount) || 0), 0),
    refund_rate: 0
  };

  // Calculate reconciliation stats
  const reconciliationStats = (() => {
    if (!reconciliationLogs || reconciliationLogs.length === 0) {
      return {
        total: 0,
        total_cash_reconciled: 0,
        total_discrepancies: 0,
        total_discrepancy_amount: 0,
        matched_count: 0,
        discrepancy_count: 0,
        average_discrepancy: 0
      };
    }

    const total = reconciliationLogs.length;
    const totalCashReconciled = reconciliationLogs.reduce((sum, log) => 
      sum + (parseFloat(log.cash_in_hand || 0)), 0
    );
    const discrepancies = reconciliationLogs.filter(log => 
      Math.abs(parseFloat(log.discrepancy || 0)) > 10
    );
    const discrepancyCount = discrepancies.length;
    const matchedCount = total - discrepancyCount;
    const totalDiscrepancyAmount = discrepancies.reduce((sum, log) => 
      sum + Math.abs(parseFloat(log.discrepancy || 0)), 0
    );
    const averageDiscrepancy = discrepancyCount > 0 
      ? totalDiscrepancyAmount / discrepancyCount 
      : 0;

    return {
      total,
      total_cash_reconciled: totalCashReconciled,
      total_discrepancies: discrepancyCount,
      total_discrepancy_amount: totalDiscrepancyAmount,
      matched_count: matchedCount,
      discrepancy_count: discrepancyCount,
      average_discrepancy: averageDiscrepancy
    };
  })();

  useLiveRefresh((opts) => {
    if (activeTab === 'invoices') {
      fetchInvoices(opts);
      fetchStats(opts);
    } else if (activeTab === 'pending' || activeTab === 'due') {
      fetchPendingPayments(opts);
    } else if (activeTab === 'refunds') {
      fetchRefunds(opts);
      fetchRefundStats(opts);
    } else if (activeTab === 'reconciliation-logs') {
      fetchReconciliationLogs(opts);
    } else if (activeTab === 'cash-collection') {
      fetchCashCollectionEntries(opts);
    }
  });


  if (loading && !invoices.length && activeTab === 'invoices') {
    return (
      <CrmSkeleton name="tier1-billing-page" loading layout="tier1-billing-full">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div style={styles.container}>
      <div style={{ padding: "12px" }}>
        {/* HEADER */}
        <div style={styles.header}>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px"
          }}>
            <div>
              <h1 style={styles.title}>Billing & Payments</h1>
              <p style={styles.subtitle}>Manage invoices, payments, and refunds</p>
            </div>
            <div style={{ 
              display: "flex", 
              gap: 8, 
              flexWrap: "wrap"
            }}>
              <button
                onClick={() => {
                  if (activeTab === 'invoices') {
                    fetchInvoices();
                    fetchStats();
                  } else if (activeTab === 'pending' || activeTab === 'due') {
                    fetchPendingPayments();
                  } else if (activeTab === 'refunds') {
                    fetchRefunds();
                    fetchRefundStats();
                  } else if (activeTab === 'reconciliation-logs') {
                    fetchReconciliationLogs();
                  } else if (activeTab === 'cash-collection') {
                    fetchCashCollectionEntries();
                  } else if (activeTab === 'expenses') {
                    setExpensesRemountKey((k) => k + 1);
                  }
                }}
                style={{
                  background: "#FFFFFF",
                  color: "#344054",
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "1px solid #D0D5DD",
                  fontWeight: 500,
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  cursor: "pointer",
                  fontSize: 12,
                  transition: "all 0.2s ease"
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#F9FAFB";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "#FFFFFF";
                }}
              >
                <FiRefreshCw size={12} /> Refresh
              </button>
            </div>
          </div>
        </div>

        {/* TAB NAVIGATION - Matching Inventory Page Style */}
        <div style={styles.tabs} className="tier1-tabs-scroll">
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'invoices' ? styles.activeTab : {})
            }}
            onClick={() => setActiveTab('invoices')}
          >
            <FiFileText size={14} />
            All Invoices
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'pending' ? styles.activeTab : {})
            }}
            onClick={() => setActiveTab('pending')}
          >
            <FiClock size={14} />
            Pending Payments
            {pendingPayments.length > 0 && (
              <span style={styles.badge}>{pendingPayments.length}</span>
            )}
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'due' ? styles.activeTab : {})
            }}
            onClick={() => setActiveTab('due')}
          >
            <FiCalendar size={14} />
            Due Payments
            {(pendingPayments.filter(p => p.due_date)).length > 0 && (
              <span style={styles.badge}>{(pendingPayments.filter(p => p.due_date)).length}</span>
            )}
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'refunds' ? styles.activeTab : {})
            }}
            onClick={() => setActiveTab('refunds')}
          >
            <FiRotateCcw size={14} />
            Refunds
            {displayRefundStats.total_refunds > 0 && (
              <span style={styles.badgeRefund}>{displayRefundStats.total_refunds}</span>
            )}
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'expenses' ? styles.activeTab : {})
            }}
            onClick={() => setActiveTab('expenses')}
          >
            <FiTrendingDown size={14} />
            Expenses
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'reconciliation-logs' ? styles.activeTab : {})
            }}
            onClick={() => setActiveTab('reconciliation-logs')}
          >
            <FiDollarSign size={14} />
            Reconciliation Logs
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'cash-collection' ? styles.activeTab : {})
            }}
            onClick={() => setActiveTab('cash-collection')}
          >
            <FiDollarSign size={14} />
            Cash Collection (Skim)
          </button>
        </div>

        {/* STATS CARDS */}
        <div className="billing-stats-grid tier1-stats-grid-fluid" style={{ gap: 8, marginBottom: 12 }}>
          {(activeTab === 'invoices' ? [
            {
              label: "Total Revenue",
              value: formatMoney(displayStats.total_revenue || 0),
              icon: FiDollarSign,
              color: "#FF7A00",
              description: "All revenue"
            },
            {
              label: "Total Paid",
              value: formatMoney(displayStats.total_paid || 0),
              icon: FiCheckCircle,
              color: "#10B981",
              description: "Amount received"
            },
            {
              label: "Pending Amount",
              value: formatMoney(displayStats.total_pending || 0),
              icon: FiClock,
              color: "#F59E0B",
              description: "Outstanding"
            },
            {
              label: "Total Invoices",
              value: displayStats.total || 0,
              icon: FiFileText,
              color: "#6366F1",
              description: "All invoices"
            }
          ] : activeTab === 'pending' ? [
            {
              label: "Jobs with Pending Payment",
              value: pendingPayments.length,
              icon: FiAlertCircle,
              color: "#F59E0B",
              description: "Awaiting payment"
            },
            {
              label: "Total Pending Amount",
              value: formatMoney(pendingPayments.reduce((sum, p) => sum + (p.balanceDue || 0), 0)),
              icon: FiDollarSign,
              color: "#EF4444",
              description: "Balance due"
            }
          ] : activeTab === 'due' ? (() => {
            const dueList = pendingPayments.filter(p => p.due_date);
            return [
              {
                label: "Due Payments",
                value: dueList.length,
                icon: FiCalendar,
                color: "#8B5CF6",
                description: "With due date assigned"
              },
              {
                label: "Total Due Amount",
                value: formatMoney(dueList.reduce((sum, p) => sum + (p.balanceDue || 0), 0)),
                icon: FiDollarSign,
                color: "#EF4444",
                description: "Balance due by due date"
              }
            ];
          })() : activeTab === 'refunds' ? [
            {
              label: "Total Refunds",
              value: displayRefundStats.total_refunds || 0,
              icon: FiRotateCcw,
              color: '#EF4444',
              description: "All refunds"
            },
            {
              label: "Total Refunded Amount",
              value: formatMoney(displayRefundStats.total_refund_amount || 0),
              icon: FiDollarSign,
              color: '#DC2626',
              description: "Amount refunded"
            },
            {
              label: "Refund Rate",
              value: `${displayRefundStats.refund_rate || 0}%`,
              icon: FiClock,
              color: '#F59E0B',
              description: "Percentage"
            }
          ] : activeTab === 'reconciliation-logs' ? [
            {
              label: "Total Reconciliations",
              value: reconciliationStats.total,
              icon: FiFileText,
              color: "#6366F1",
              description: "All entries"
            },
            {
              label: "Total Cash Reconciled",
              value: formatMoney(reconciliationStats.total_cash_reconciled),
              icon: FiDollarSign,
              color: "#10B981",
              description: "Cash in hand"
            },
            {
              label: "Discrepancies",
              value: reconciliationStats.discrepancy_count,
              icon: FiAlertCircle,
              color: "#EF4444",
              description: `> ${getCurrSym()}10 difference`
            }
          ] : activeTab === 'cash-collection' ? [
            {
              label: "Total Collections",
              value: cashCollectionEntries.length || 0,
              icon: FiFileText,
              color: "#6366F1",
              description: "Collection entries"
            },
            {
              label: "Total Cash Amount",
              value: formatMoney(cashCollectionEntries.reduce((sum, e) => sum + (parseFloat(e.cash_amount) || 0), 0)),
              icon: FiDollarSign,
              color: "#FF7A00",
              description: "Total cash in store"
            },
            {
              label: "Total Skimmed",
              value: formatMoney(cashCollectionEntries.reduce((sum, e) => sum + (parseFloat(e.skimmed_amount) || 0), 0)),
              icon: FiCheckCircle,
              color: "#10B981",
              description: "Amount collected"
            }
          ] : activeTab === 'expenses' ? [
            {
              label: "By location",
              value: "—",
              icon: FiTrendingDown,
              color: "#DC2626",
              description: "Filter the table by branch"
            },
            {
              label: "Internal only",
              value: "—",
              icon: FiFileText,
              color: "#6B7280",
              description: "Not customer invoices"
            }
          ] : []).map((stat, i) => (
            <div
              key={i}
              style={{
                background: "#FFFFFF",
                padding: "12px",
                borderRadius: 8,
                border: `1px solid #E5E5E5`,
                transition: "all 0.2s ease",
                cursor: "pointer",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.1)";
                e.currentTarget.style.borderColor = stat.color;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.boxShadow = "none";
                e.currentTarget.style.borderColor = "#E5E5E5";
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  background: stat.color,
                  borderRadius: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}>
                  <stat.icon size={14} color="white" />
                </div>
                
                <div>
                  <div style={{ 
                    fontSize: 16, 
                    fontWeight: 800, 
                    color: stat.color,
                    lineHeight: 1,
                    marginBottom: 2
                  }}>
                    {stat.value}
                  </div>
                  <div style={{ 
                    fontSize: 11, 
                    color: "#4B4B4B", 
                    fontWeight: 600,
                    marginBottom: 2
                  }}>
                    {stat.label}
                  </div>
                  <div style={{ 
                    fontSize: 10, 
                    color: "#4B4B4B",
                    fontWeight: 500
                  }}>
                    {stat.description}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Content Section - Matching Inventory Page */}
        <div style={styles.content}>
        {/* INVOICES TAB */}
        {activeTab === 'invoices' && (
          <div>
            {/* Wide Search Bar with Filters */}
            <div style={{ 
              background: "#FFFFFF",
              borderRadius: 8,
              padding: "12px 16px",
              marginBottom: 12,
              border: `1px solid #E5E5E5`,
            }}>
              <div style={{ 
                display: "flex",
                gap: 12,
                alignItems: "center",
                flexWrap: "wrap"
              }}>
                {/* Search Input */}
                <div
                  className="tier1-search-field"
                  style={{
                  position: "relative",
                  flex: "1 1 200px",
                  minWidth: 0
                }}>
                  <FiSearch 
                    style={{
                      position: "absolute",
                      left: 12,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "#4B4B4B",
                      fontSize: 14,
                      zIndex: 2
                    }}
                  />
                  <input
                    placeholder="Search by job, customer..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "8px 8px 8px 32px",
                      borderRadius: 6,
                      border: `1px solid #E5E5E5`,
                      background: "#FFFFFF",
                      fontSize: 12,
                      fontWeight: 500,
                      transition: "all 0.2s ease",
                      outline: "none"
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "#FF7A00";
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "#E5E5E5";
                    }}
                  />
                </div>

                {/* Status Filter */}
                <div style={{ position: "relative" }}>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    style={{
                      padding: "8px 32px 8px 28px",
                      borderRadius: 6,
                      border: `1px solid #E5E5E5`,
                      background: "#FFFFFF",
                      fontSize: 12,
                      fontWeight: 500,
                      color: filterStatus !== 'all' ? "#1A1A1A" : "#4B4B4B",
                      cursor: "pointer",
                      outline: "none",
                      appearance: "none",
                      minWidth: 140,
                      transition: "all 0.2s ease"
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = "#FF7A00";
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = "#E5E5E5";
                    }}
                  >
                    <option value="all">All Status</option>
                    <option value="draft">Draft</option>
                    <option value="pending">Pending</option>
                    <option value="partial">Partial</option>
                    <option value="paid">Paid</option>
                    <option value="overdue">Overdue</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                  <FiFilter 
                    style={{
                      position: "absolute",
                      left: 8,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: filterStatus !== 'all' ? "#FF7A00" : "#4B4B4B",
                      fontSize: 14,
                      pointerEvents: "none"
                    }}
                  />
                  <FiChevronDown 
                    style={{
                      position: "absolute",
                      right: 8,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "#4B4B4B",
                      fontSize: 12,
                      pointerEvents: "none"
                    }}
                  />
                </div>
              </div>
            </div>

            <div style={styles.section}>
              <div style={styles.sectionHeader}>
                <h2 style={styles.sectionTitle}>All Invoices</h2>
              </div>

          <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHeader}>
                  <th style={styles.th}>Job Code</th>
                  <th style={styles.th}>Customer</th>
                  <th style={styles.th}>Total Amount</th>
                  <th style={styles.th}>Paid Amount</th>
                  <th style={styles.th}>Balance Due</th>
                  <th style={styles.th}>Date</th>
                  <th style={styles.th}>Status</th>
                  <th style={styles.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={styles.noData}>
                      <FiFileText size={32} />
                      <span>No invoices found</span>
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((invoice, index) => {
                    const isRefunded = invoice.isRefunded || invoice.status === 'refunded' || (invoice.totalRefunded || 0) > 0;
                    const canRefund = (invoice.totalPaid || 0) > 0 && invoice.job_id && !isRefunded;
                    return (
                      <tr
                        key={invoice.id}
                        style={{
                          ...styles.tr,
                          background: index % 2 === 0 ? '#FFFFFF' : '#F9FAFB'
                        }}
                      >
                        <td style={styles.td}>
                          <strong>{invoice.jobs?.job_code || `INV-${invoice.id}`}</strong>
                        </td>
                        <td style={styles.td}>
                          <div style={{ fontWeight: '600', marginBottom: '2px' }}>
                            {invoice.customers?.name || 'N/A'}
                          </div>
                          <div style={{ fontSize: '12px', color: '#6B7280' }}>
                            {invoice.customers?.phone || '-'}
                          </div>
                        </td>
                        <td style={styles.td}>
                          <strong>{formatMoney(parseFloat(invoice.total || 0))}</strong>
                        </td>
                        <td style={styles.td}>
                          <span style={{ color: '#10B981', fontWeight: '600' }}>
                            {formatMoney(invoice.totalPaid || 0)}
                          </span>
                        </td>
                        <td style={styles.td}>
                          <span style={{
                            color: invoice.balanceDue > 0 ? '#EF4444' : '#6B7280',
                            fontWeight: '600'
                          }}>
                            {formatMoney(invoice.balanceDue || 0)}
                          </span>
                        </td>
                        <td style={styles.td}>
                          {new Date(invoice.issue_date || invoice.created_at).toLocaleDateString('en-IN')}
                        </td>
                        <td style={styles.td}>
                          {getStatusBadge(invoice.status, invoice.due_date)}
                        </td>
                        <td style={styles.td}>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            {/* Download Invoice Button - Only show for paid invoices */}
                            {invoice.job_id && (invoice.status === 'paid' || (invoice.totalPaid || 0) > 0) ? (
                              <button
                                onClick={() => handleDownloadInvoicePdf(invoice.job_id, invoice.invoice_number)}
                                style={styles.downloadButton}
                                title="Download Invoice PDF"
                              >
                                <FiDownload size={14} />
                              </button>
                            ) : null}
                            {canRefund ? (
                              <button
                                onClick={() => openRefundModal(invoice)}
                                style={styles.refundButton}
                                title="Process Refund"
                                onMouseEnter={(e) => {
                                  e.target.style.background = '#DC2626';
                                  e.target.style.transform = 'translateY(-1px)';
                                }}
                                onMouseLeave={(e) => {
                                  e.target.style.background = '#EF4444';
                                  e.target.style.transform = 'translateY(0)';
                                }}
                              >
                                <FiRotateCcw size={14} />
                                Refund
                              </button>
                            ) : isRefunded ? (
                              <button
                                disabled
                                style={{
                                  ...styles.refundButton,
                                  background: '#9CA3AF',
                                  cursor: 'not-allowed',
                                  opacity: 0.6
                                }}
                                title="Already Refunded"
                              >
                                <FiRotateCcw size={14} />
                                Refunded
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
            </div>
          </div>
            )}

            {/* PENDING PAYMENTS TAB */}
            {activeTab === 'pending' && (
              <div style={styles.section}>
                <div style={styles.sectionHeader}>
                  <h2 style={styles.sectionTitle}>Pending Payments</h2>
                  <p style={styles.sectionSubtitle}>Completed jobs awaiting final payment</p>
                </div>

          <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHeader}>
                  <th style={styles.th}>Job Code</th>
                  <th style={styles.th}>Customer</th>
                  <th style={styles.th}>Vehicle</th>
                  <th style={styles.th}>Total Amount</th>
                  <th style={styles.th}>Paid</th>
                  <th style={styles.th}>Balance Due</th>
                  <th style={styles.th}>Status</th>
                  <th style={styles.th}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loadingPending ? (
                  <tr>
                    <td colSpan="8" style={{ ...styles.noData, padding: "24px 16px", verticalAlign: "top" }}>
                      <CrmSkeleton name="tier1-billing-pending" loading layout="tier1-billing-table">
                        <div style={{ minHeight: 180, width: "100%" }} />
                      </CrmSkeleton>
                    </td>
                  </tr>
                ) : pendingPayments.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={styles.noData}>
                      <FiCheckCircle size={32} color="#10B981" />
                      <span>No pending payments - All jobs are fully paid!</span>
                    </td>
                  </tr>
                ) : (
                  pendingPayments.map((item, index) => (
                    <tr
                      key={item.id}
                      style={{
                        ...styles.tr,
                        background: index % 2 === 0 ? '#FFFFFF' : '#F9FAFB'
                      }}
                    >
                      <td style={styles.td}>
                        <strong>{item.jobs?.job_code || `Job #${item.job_id}`}</strong>
                      </td>
                      <td style={styles.td}>
                        <div style={{ fontWeight: '600', marginBottom: '2px' }}>
                          {item.customers?.name || item.jobs?.customer_name || 'N/A'}
                        </div>
                        <div style={{ fontSize: '12px', color: '#6B7280' }}>
                          {item.customers?.phone || '-'}
                        </div>
                      </td>
                      <td style={styles.td}>
                        {item.jobs?.vehicle || '-'}
                      </td>
                      <td style={styles.td}>
                        <strong>{formatMoney(parseFloat(item.total || 0))}</strong>
                      </td>
                      <td style={styles.td}>
                        <span style={{ color: '#10B981', fontWeight: '600' }}>
                          {formatMoney(item.totalPaid || 0)}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <span style={{
                          color: '#EF4444',
                          fontWeight: '700',
                          fontSize: '14px'
                        }}>
                          {formatMoney(item.balanceDue || 0)}
                        </span>
                      </td>
                      <td style={styles.td}>
                        {getStatusBadge(item.status, item.due_date)}
                      </td>
                      <td style={styles.td}>
                        <button
                          onClick={() => openPaymentModal(item)}
                          style={styles.completePaymentButton}
                        >
                          <FiDollarSign size={14} />
                          Complete Payment
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
            </div>
            )}

            {/* DUE PAYMENTS TAB */}
            {activeTab === 'due' && (
              <div style={styles.section}>
                <div style={styles.sectionHeader}>
                  <h2 style={styles.sectionTitle}>Due Payments</h2>
                  <p style={styles.sectionSubtitle}>Payments with an assigned due date</p>
                </div>

                <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
                  <table style={styles.table}>
                    <thead>
                      <tr style={styles.tableHeader}>
                        <th style={styles.th}>Job Code</th>
                        <th style={styles.th}>Customer</th>
                        <th style={styles.th}>Vehicle</th>
                        <th style={styles.th}>Total Amount</th>
                        <th style={styles.th}>Paid</th>
                        <th style={styles.th}>Balance Due</th>
                        <th style={styles.th}>Due Date</th>
                        <th style={styles.th}>Status</th>
                        <th style={styles.th}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadingPending ? (
                        <tr>
                          <td colSpan="9" style={{ ...styles.noData, padding: "24px 16px", verticalAlign: "top" }}>
                            <CrmSkeleton name="tier1-billing-due" loading layout="tier1-billing-table">
                              <div style={{ minHeight: 180, width: "100%" }} />
                            </CrmSkeleton>
                          </td>
                        </tr>
                      ) : (pendingPayments.filter(p => p.due_date)).length === 0 ? (
                        <tr>
                          <td colSpan="9" style={styles.noData}>
                            <FiCalendar size={32} color="#8B5CF6" />
                            <span>No due payments – no payments with a due date assigned</span>
                          </td>
                        </tr>
                      ) : (
                        (pendingPayments.filter(p => p.due_date)).map((item, index) => (
                          <tr
                            key={item.id}
                            style={{
                              ...styles.tr,
                              background: index % 2 === 0 ? '#FFFFFF' : '#F5F3FF'
                            }}
                          >
                            <td style={styles.td}>
                              <strong>{item.jobs?.job_code || `Job #${item.job_id}`}</strong>
                            </td>
                            <td style={styles.td}>
                              <div style={{ fontWeight: '600', marginBottom: '2px' }}>
                                {item.customers?.name || item.jobs?.customer_name || 'N/A'}
                              </div>
                              <div style={{ fontSize: '12px', color: '#6B7280' }}>
                                {item.customers?.phone || '-'}
                              </div>
                            </td>
                            <td style={styles.td}>
                              {item.jobs?.vehicle || '-'}
                            </td>
                            <td style={styles.td}>
                              <strong>{formatMoney(parseFloat(item.total || 0))}</strong>
                            </td>
                            <td style={styles.td}>
                              <span style={{ color: '#10B981', fontWeight: '600' }}>
                                {formatMoney(item.totalPaid || 0)}
                              </span>
                            </td>
                            <td style={styles.td}>
                              <span style={{
                                color: '#EF4444',
                                fontWeight: '700',
                                fontSize: '14px'
                              }}>
                                {formatMoney(item.balanceDue || 0)}
                              </span>
                            </td>
                            <td style={styles.td}>
                              <span style={{ fontSize: '12px', color: '#8B5CF6', fontWeight: '600' }}>
                                {new Date(item.due_date).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                              </span>
                            </td>
                            <td style={styles.td}>
                              {getStatusBadge(item.status, item.due_date)}
                            </td>
                            <td style={styles.td}>
                              <button
                                onClick={() => openPaymentModal(item)}
                                style={styles.completePaymentButton}
                              >
                                <FiDollarSign size={14} />
                                Complete Payment
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* REFUNDS TAB */}
            {activeTab === 'refunds' && (
              <div>
                {/* Wide Search Bar */}
                <div style={{ 
                  background: "#FFFFFF",
                  borderRadius: 8,
                  padding: "12px 16px",
                  marginBottom: 12,
                  border: `1px solid #E5E5E5`,
                }}>
                  <div style={{ 
                    display: "flex",
                    gap: 12,
                    alignItems: "center",
                    flexWrap: "wrap"
                  }}>
                    {/* Search Input */}
                    <div
                      className="tier1-search-field"
                      style={{
                      position: "relative",
                      flex: "1 1 200px",
                      minWidth: 0
                    }}>
                      <FiSearch 
                        style={{
                          position: "absolute",
                          left: 12,
                          top: "50%",
                          transform: "translateY(-50%)",
                          color: "#4B4B4B",
                          fontSize: 14,
                          zIndex: 2
                        }}
                      />
                      <input
                        placeholder="Search refunds..."
                        value={refundSearch}
                        onChange={(e) => setRefundSearch(e.target.value)}
                        style={{
                          width: "100%",
                          padding: "8px 8px 8px 32px",
                          borderRadius: 6,
                          border: `1px solid #E5E5E5`,
                          background: "#FFFFFF",
                          fontSize: 12,
                          fontWeight: 500,
                          transition: "all 0.2s ease",
                          outline: "none"
                        }}
                        onFocus={(e) => {
                          e.currentTarget.style.borderColor = "#FF7A00";
                        }}
                        onBlur={(e) => {
                          e.currentTarget.style.borderColor = "#E5E5E5";
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div style={styles.section}>
                  <div style={styles.sectionHeader}>
                    <h2 style={styles.sectionTitle}>Refunds</h2>
                  </div>

          <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
            <table style={styles.table}>
              <thead>
                <tr style={styles.tableHeader}>
                  <th style={styles.th}>Job Code</th>
                  <th style={styles.th}>Customer</th>
                  <th style={styles.th}>Vehicle</th>
                  <th style={styles.th}>Original Amount</th>
                  <th style={styles.th}>Refund Amount</th>
                  <th style={styles.th}>Refund Date</th>
                  <th style={styles.th}>Reason</th>
                  <th style={styles.th}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loadingRefunds ? (
                  <tr>
                    <td colSpan="8" style={{ ...styles.noData, padding: "24px 16px", verticalAlign: "top" }}>
                      <CrmSkeleton name="tier1-billing-refunds" loading layout="tier1-billing-table">
                        <div style={{ minHeight: 180, width: "100%" }} />
                      </CrmSkeleton>
                    </td>
                  </tr>
                ) : filteredRefunds.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={styles.noData}>
                      <FiRotateCcw size={32} />
                      <span>No refunds found</span>
                    </td>
                  </tr>
                ) : (
                  filteredRefunds.map((refund, index) => (
                    <tr
                      key={refund.id}
                      style={{
                        ...styles.tr,
                        background: index % 2 === 0 ? '#FFFFFF' : '#FEF2F2'
                      }}
                    >
                      <td style={styles.td}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong>{refund.jobs?.job_code || `Job #${refund.job_id}`}</strong>
                          <span style={styles.refundedBadge}>REFUNDED</span>
                        </div>
                      </td>
                      <td style={styles.td}>
                        <strong>{refund.jobs?.customer_name || 'N/A'}</strong>
                      </td>
                      <td style={styles.td}>
                        {refund.jobs?.vehicle || 'N/A'}
                      </td>
                      <td style={styles.td}>
                        {formatMoney(parseFloat(refund.original_amount || 0))}
                      </td>
                      <td style={styles.td}>
                        <span style={{ fontWeight: '700', color: '#DC2626' }}>
                          {formatMoney(parseFloat(refund.refund_amount || 0))}
                        </span>
                      </td>
                      <td style={styles.td}>
                        {refund.refund_date
                          ? new Date(refund.refund_date).toLocaleDateString('en-IN')
                          : 'N/A'}
                      </td>
                      <td style={styles.td}>
                        <div style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {refund.refund_reason || '-'}
                        </div>
                      </td>
                      <td style={styles.td}>
                        <button
                          onClick={() => handleDownloadRefundPdf(refund.job_id)}
                          style={styles.downloadRefundButton}
                          title="Download Refund Receipt"
                        >
                          <FiDownload size={14} />
                          Receipt
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
            </div>
          </div>
            )}

            {/* RECONCILIATION LOGS TAB */}
            {activeTab === 'reconciliation-logs' && (
              <div style={styles.section}>
                <div style={styles.sectionHeader}>
                  <div>
                    <h2 style={styles.sectionTitle}>Cash Reconciliation Logs</h2>
                    <p style={styles.sectionSubtitle}>View history of daily cash reconciliations</p>
                  </div>
                  <button
                    onClick={openReconciliationModal}
                    style={styles.addButton}
                  >
                    <FiDollarSign size={14} />
                    Add Reconciliation
                  </button>
                </div>

                <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
                  {loadingLogs ? (
                    <div style={{ ...styles.noData, padding: "24px 16px" }}>
                      <CrmSkeleton name="tier1-billing-reconciliation" loading layout="tier1-billing-section">
                        <div style={{ minHeight: 200, width: "100%" }} />
                      </CrmSkeleton>
                    </div>
                  ) : reconciliationLogs.length === 0 ? (
                    <div style={styles.noData}>
                      <FiDollarSign size={32} />
                      <span>No reconciliation logs found</span>
                      <p style={{ fontSize: '12px', color: '#6B7280', marginTop: '8px' }}>
                        Click "Add Reconciliation" to create your first reconciliation entry
                      </p>
                    </div>
                  ) : (
                    <table style={styles.table}>
                      <thead>
                        <tr style={styles.tableHeader}>
                          <th style={styles.th}>Date</th>
                          <th style={styles.th}>Cash in Hand</th>
                          <th style={styles.th}>Cash from Invoices</th>
                          <th style={styles.th}>Discrepancy</th>
                          <th style={styles.th}>Status</th>
                          <th style={styles.th}>Created By</th>
                          <th style={styles.th}>Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reconciliationLogs.map((log, index) => {
                          const discrepancy = parseFloat(log.discrepancy || 0);
                          const hasDiscrepancy = Math.abs(discrepancy) > 10;
                          return (
                            <tr
                              key={log.id}
                              style={{
                                ...styles.tr,
                                background: index % 2 === 0 ? '#FFFFFF' : '#F9FAFB'
                              }}
                            >
                              <td style={styles.td}>
                                {new Date(log.report_date).toLocaleDateString('en-IN')}
                              </td>
                              <td style={styles.td}>
                                <strong>{formatMoney(parseFloat(log.cash_in_hand || 0))}</strong>
                              </td>
                              <td style={styles.td}>
                                <span style={{ color: '#10B981', fontWeight: '600' }}>
                                  {formatMoney(parseFloat(log.cash_punched || 0))}
                                </span>
                              </td>
                              <td style={styles.td}>
                                <span style={{
                                  color: hasDiscrepancy ? '#DC2626' : '#16A34A',
                                  fontWeight: '700',
                                  fontSize: '14px'
                                }}>
                                  {discrepancy >= 0 ? '+' : ''}{formatMoney(Math.abs(discrepancy))}
                                </span>
                                {hasDiscrepancy && (
                                  <div style={{ fontSize: '10px', color: '#DC2626', marginTop: '2px' }}>
                                    ⚠️ Alert Sent
                                  </div>
                                )}
                              </td>
                              <td style={styles.td}>
                                {hasDiscrepancy ? (
                                  <span style={{
                                    padding: '4px 10px',
                                    borderRadius: '12px',
                                    fontSize: '11px',
                                    fontWeight: '700',
                                    backgroundColor: '#FEE2E2',
                                    color: '#991B1B',
                                    textTransform: 'uppercase'
                                  }}>
                                    Discrepancy
                                  </span>
                                ) : (
                                  <span style={{
                                    padding: '4px 10px',
                                    borderRadius: '12px',
                                    fontSize: '11px',
                                    fontWeight: '700',
                                    backgroundColor: '#D1FAE5',
                                    color: '#065F46',
                                    textTransform: 'uppercase'
                                  }}>
                                    Matched
                                  </span>
                                )}
                              </td>
                              <td style={styles.td}>
                                {log.created_by_user?.name || 'N/A'}
                              </td>
                              <td style={styles.td}>
                                <div style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {log.notes || '-'}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'cash-collection' && (
              <div style={styles.section}>
                <div style={styles.sectionHeader}>
                  <div>
                    <h2 style={styles.sectionTitle}>Cash Collection (Skim)</h2>
                    <p style={styles.sectionSubtitle}>Record cash collection when store cash exceeds $10,000</p>
                  </div>
                  <button
                    onClick={openCashCollectionModal}
                    style={styles.addButton}
                  >
                    <FiDollarSign size={14} />
                    Add Collection Entry
                  </button>
                </div>

                <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
                  {loadingCashCollection ? (
                    <div style={{ ...styles.noData, padding: "24px 16px" }}>
                      <CrmSkeleton name="tier1-billing-cash-collection" loading layout="tier1-billing-section">
                        <div style={{ minHeight: 200, width: "100%" }} />
                      </CrmSkeleton>
                    </div>
                  ) : cashCollectionEntries.length === 0 ? (
                    <div style={styles.noData}>
                      <FiDollarSign size={32} />
                      <span>No cash collection entries found</span>
                      <p style={{ fontSize: '12px', color: '#6B7280', marginTop: '8px' }}>
                        Click "Add Collection Entry" to record cash collection when cash exceeds $10,000
                      </p>
                    </div>
                  ) : (
                    <table style={styles.table}>
                      <thead>
                        <tr style={styles.tableHeader}>
                          <th style={styles.th}>Date</th>
                          <th style={styles.th}>Location</th>
                          <th style={styles.th}>Cash Amount</th>
                          <th style={styles.th}>Skimmed Amount</th>
                          <th style={styles.th}>Collected By</th>
                          <th style={styles.th}>Notes</th>
                          <th style={styles.th}>Created At</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cashCollectionEntries.map((entry, index) => (
                          <tr key={entry.id} style={{
                            ...styles.tr,
                            background: index % 2 === 0 ? '#FFFFFF' : '#F9FAFB'
                          }}>
                            <td style={styles.td}>
                              {new Date(entry.collection_date).toLocaleDateString('en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric'
                              })}
                            </td>
                            <td style={styles.td}>
                              {entry.locations?.name || 'N/A'}
                            </td>
                            <td style={styles.td}>
                              <strong style={{ color: '#FF7A00' }}>
                                {formatMoney(parseFloat(entry.cash_amount || 0))}
                              </strong>
                            </td>
                            <td style={styles.td}>
                              <strong style={{ color: '#10B981' }}>
                                {formatMoney(parseFloat(entry.skimmed_amount || 0))}
                              </strong>
                            </td>
                            <td style={styles.td}>
                              {entry.collected_by_name || entry.collected_by_user?.name || 'N/A'}
                            </td>
                            <td style={styles.td}>
                              <div style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {entry.notes || '-'}
                              </div>
                            </td>
                            <td style={styles.td}>
                              {new Date(entry.created_at).toLocaleString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'expenses' && (
              <BillingExpensesTab
                key={expensesRemountKey}
                restrictToLocationId={null}
                showLocationFilter
                locations={locations}
              />
            )}
        </div>
        </div>

      {/* REFUND MODAL */}
      {showRefundModal && selectedInvoiceForRefund && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <ModalHeader
              variant="bordered"
              title="Process Refund"
              onBack={() => {
                setShowRefundModal(false);
                setRefundInfo(null);
                setRefundAmount('');
                setRefundReason('');
                setRefundMethod('cash');
              }}
            />

            {loadingRefundInfo ? (
              <div style={{ padding: "24px 16px" }}>
                <CrmSkeleton name="tier1-billing-refund-modal" loading layout="tier1-modal-form">
                  <div style={{ minHeight: 220, width: "100%" }} />
                </CrmSkeleton>
              </div>
            ) : (
              <form onSubmit={handleProcessRefund}>
                <div style={styles.modalBody}>
                  <div style={styles.jobInfo}>
                    <div style={styles.jobInfoRow}>
                      <span style={styles.jobInfoLabel}>Job:</span>
                      <strong>{selectedInvoiceForRefund.jobs?.job_code || `Job #${selectedInvoiceForRefund.job_id}`}</strong>
                    </div>
                    <div style={styles.jobInfoRow}>
                      <span style={styles.jobInfoLabel}>Customer:</span>
                      <strong>{selectedInvoiceForRefund.customers?.name || selectedInvoiceForRefund.jobs?.customer_name || 'N/A'}</strong>
                    </div>
                    <div style={styles.jobInfoRow}>
                      <span style={styles.jobInfoLabel}>Total Amount:</span>
                      <strong>{formatMoney(parseFloat(selectedInvoiceForRefund.total || 0))}</strong>
                    </div>
                    <div style={styles.jobInfoRow}>
                      <span style={styles.jobInfoLabel}>Total Paid:</span>
                      <span style={{ color: '#10B981', fontWeight: '600' }}>
                        {formatMoney(refundInfo?.total_paid || selectedInvoiceForRefund.totalPaid || 0)}
                      </span>
                    </div>
                    {refundInfo?.total_refunded > 0 && (
                      <div style={styles.jobInfoRow}>
                        <span style={styles.jobInfoLabel}>Already Refunded:</span>
                        <span style={{ color: '#EF4444', fontWeight: '600' }}>
                          {formatMoney(refundInfo.total_refunded || 0)}
                        </span>
                      </div>
                    )}
                    <div style={{ ...styles.jobInfoRow, marginTop: '8px', paddingTop: '8px', borderTop: '1px solid #E5E5E5' }}>
                      <span style={styles.jobInfoLabel}>Refundable Amount:</span>
                      <span style={{ color: '#EF4444', fontWeight: '700', fontSize: '16px' }}>
                        {formatMoney(refundInfo?.refundable_amount || selectedInvoiceForRefund.totalPaid || 0)}
                      </span>
                    </div>
                  </div>

                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Refund Amount *</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(e.target.value)}
                      style={styles.input}
                      required
                      max={refundInfo?.refundable_amount || selectedInvoiceForRefund.totalPaid || 0}
                      placeholder="Enter refund amount"
                    />
                    <small style={{ color: '#6B7280', fontSize: '12px', marginTop: '4px' }}>
                      Maximum: {formatMoney(refundInfo?.refundable_amount || selectedInvoiceForRefund.totalPaid || 0)}
                    </small>
                  </div>

                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Refund Method *</label>
                    <select
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value)}
                      style={styles.input}
                      required
                    >
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="cheque">Cheque</option>
                    </select>
                  </div>

                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Refund Reason *</label>
                    <textarea
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      style={{ ...styles.input, minHeight: '80px', resize: 'vertical' }}
                      placeholder="Enter reason for refund (required)"
                      required
                    />
                  </div>
                </div>

                <div className="crm-modal-footer" style={styles.formActions}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRefundModal(false);
                      setRefundInfo(null);
                      setRefundAmount('');
                      setRefundReason('');
                      setRefundMethod('cash');
                    }}
                    style={styles.secondaryButton}
                    disabled={processingRefund}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{
                      ...styles.refundButtonModal,
                      opacity: (processingRefund || !refundReason.trim()) ? 0.6 : 1,
                      cursor: (processingRefund || !refundReason.trim()) ? 'not-allowed' : 'pointer'
                    }}
                    disabled={processingRefund || !refundReason.trim()}
                    onMouseEnter={(e) => {
                      if (!processingRefund && refundReason.trim()) {
                        e.target.style.background = '#DC2626';
                        e.target.style.transform = 'translateY(-1px)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!processingRefund && refundReason.trim()) {
                        e.target.style.background = '#EF4444';
                        e.target.style.transform = 'translateY(0)';
                      }
                    }}
                  >
                    {processingRefund ? 'Processing...' : 'Process Refund'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* CASH COLLECTION MODAL */}
      {showCashCollectionModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <ModalHeader
              variant="bordered"
              title="Cash Collection (Skim)"
              onBack={() => {
                setShowCashCollectionModal(false);
                setCashAmount('');
                setSkimmedAmount('');
                setCashCollectionLocationId('');
                setCashCollectionNotes('');
                setExistingCashCollectionEntry(null);
              }}
            />

            <form onSubmit={handleSubmitCashCollection}>
              <div style={styles.modalBody}>
                <p style={{ fontSize: '13px', color: '#6B7280', marginBottom: '16px', lineHeight: 1.5 }}>
                  Record cash collection when store cash exceeds $10,000. Enter the total cash amount and the amount that was skimmed/collected.
                </p>

                {existingCashCollectionEntry && (
                  <div style={{
                    background: '#FEF3C7',
                    border: '1px solid #FCD34D',
                    borderRadius: '8px',
                    padding: '12px',
                    marginBottom: '16px'
                  }}>
                    <div style={{ fontSize: '12px', color: '#92400E', fontWeight: 600, marginBottom: '4px' }}>
                      Existing Entry Found
                    </div>
                    <div style={{ fontSize: '11px', color: '#78350F' }}>
                      An entry already exists for this date and location. You can update it below.
                    </div>
                  </div>
                )}

                {/* Location * */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Location *</label>
                  <select
                    value={cashCollectionLocationId}
                    onChange={async (e) => {
                      setCashCollectionLocationId(e.target.value);
                      setExistingCashCollectionEntry(null);
                      setCashAmount('');
                      setSkimmedAmount('');
                      setCashCollectionNotes('');
                      if (e.target.value && cashCollectionDate) {
                        await checkExistingCashCollectionEntry();
                      }
                    }}
                    style={styles.input}
                    required
                    disabled={loadingLocations}
                  >
                    <option value="">Select a location</option>
                    {locations.map(location => (
                      <option key={location.id} value={location.id}>
                        {location.name} {location.branch_code ? `(${location.branch_code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Date * */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Date *</label>
                  <input
                    type="date"
                    value={cashCollectionDate}
                    onChange={async (e) => {
                      setCashCollectionDate(e.target.value);
                      setExistingCashCollectionEntry(null);
                      setCashAmount('');
                      setSkimmedAmount('');
                      setCashCollectionNotes('');
                      if (e.target.value && cashCollectionLocationId) {
                        await checkExistingCashCollectionEntry();
                      }
                    }}
                    style={styles.input}
                    required
                    max={new Date().toISOString().split('T')[0]}
                  />
                </div>

                {/* Cash Amount * */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Cash Amount (Total in Store) *</label>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
                    <input
                      type="number"
                      min="10000"
                      step="0.01"
                      value={cashAmount}
                      onChange={(e) => setCashAmount(e.target.value)}
                      style={{ ...styles.input, flex: 1 }}
                      placeholder="10000"
                      required
                      disabled={loadingCashAmount}
                    />
                    <button
                      type="button"
                      onClick={fetchCashAmountFromPayments}
                      disabled={loadingCashAmount || !cashCollectionDate || !cashCollectionLocationId}
                      style={{
                        ...styles.secondaryButton,
                        padding: '10px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap',
                        opacity: (loadingCashAmount || !cashCollectionDate || !cashCollectionLocationId) ? 0.5 : 1,
                        cursor: (loadingCashAmount || !cashCollectionDate || !cashCollectionLocationId) ? 'not-allowed' : 'pointer'
                      }}
                      title="Refresh cash amount from cash payments"
                    >
                      {loadingCashAmount ? (
                        <div style={{ ...styles.spinner, width: '14px', height: '14px', borderWidth: '2px' }} aria-hidden />
                      ) : (
                        <>
                          <FiRefreshCw size={14} />
                          Refresh
                        </>
                      )}
                    </button>
                  </div>
                  <small style={{ color: '#6B7280', fontSize: '12px', marginTop: '4px' }}>
                    {cashCollectionDate && cashCollectionLocationId 
                      ? 'Automatically fetched from cash payments. Click Refresh to update.'
                      : 'Must be at least $10,000 to require cash collection entry. Select date and location to auto-fetch.'}
                  </small>
                </div>

                {/* Skimmed Amount * */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Skimmed Amount (Collected) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={skimmedAmount}
                    onChange={(e) => setSkimmedAmount(e.target.value)}
                    style={styles.input}
                    placeholder="0"
                    required
                  />
                  <small style={{ color: '#6B7280', fontSize: '12px', marginTop: '4px' }}>
                    Enter the amount that was collected/skimmed from the store
                  </small>
                </div>

                {/* Notes (Optional) */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Notes (Optional)</label>
                  <textarea
                    value={cashCollectionNotes}
                    onChange={(e) => setCashCollectionNotes(e.target.value)}
                    style={{ ...styles.input, minHeight: '80px', resize: 'vertical' }}
                    placeholder="Add any notes about the cash collection..."
                  />
                </div>
              </div>

              <div className="crm-modal-footer" style={styles.formActions}>
                <button
                  type="button"
                  onClick={() => {
                    setShowCashCollectionModal(false);
                    setCashAmount('');
                    setSkimmedAmount('');
                    setCashCollectionLocationId('');
                    setCashCollectionNotes('');
                    setExistingCashCollectionEntry(null);
                  }}
                  style={styles.secondaryButton}
                  disabled={submittingCashCollection}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    ...styles.addButton,
                    opacity: submittingCashCollection ? 0.6 : 1,
                    cursor: submittingCashCollection ? 'not-allowed' : 'pointer'
                  }}
                  disabled={submittingCashCollection}
                >
                  {submittingCashCollection ? 'Submitting...' : existingCashCollectionEntry ? 'Update Entry' : 'Submit Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PAYMENT MODAL */}
      {showPaymentModal && selectedJobForPayment && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <ModalHeader
              variant="bordered"
              title="Complete Payment"
              onBack={() => setShowPaymentModal(false)}
            />

            <form onSubmit={handleCompletePayment}>
              <div style={styles.modalBody}>
                <div style={styles.jobInfo}>
                  <div style={styles.jobInfoRow}>
                    <span style={styles.jobInfoLabel}>Job:</span>
                    <strong>{selectedJobForPayment.jobs?.job_code || `Job #${selectedJobForPayment.job_id}`}</strong>
                  </div>
                  <div style={styles.jobInfoRow}>
                    <span style={styles.jobInfoLabel}>Customer:</span>
                    <strong>{selectedJobForPayment.customers?.name || selectedJobForPayment.jobs?.customer_name || 'N/A'}</strong>
                  </div>
                  <div style={styles.jobInfoRow}>
                    <span style={styles.jobInfoLabel}>Total Amount:</span>
                    <strong>{formatMoney(parseFloat(selectedJobForPayment.total || 0))}</strong>
                  </div>
                  <div style={styles.jobInfoRow}>
                    <span style={styles.jobInfoLabel}>Already Paid:</span>
                    <span style={{ color: '#10B981', fontWeight: '600' }}>
                      {formatMoney(selectedJobForPayment.totalPaid || 0)}
                    </span>
                  </div>
                  <div style={{ ...styles.jobInfoRow, marginTop: '8px', paddingTop: '8px', borderTop: '1px solid #E5E5E5' }}>
                    <span style={styles.jobInfoLabel}>Balance Due:</span>
                    <span style={{ color: '#EF4444', fontWeight: '700', fontSize: '16px' }}>
                      {formatMoney(selectedJobForPayment.balanceDue || 0)}
                    </span>
                  </div>
                </div>

                {/* Payment Status Selection */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Payment Status *</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentStatus('paid');
                        setPaymentAmount(selectedJobForPayment.balanceDue || '');
                      }}
                      style={{
                        flex: 1,
                        padding: '10px',
                        border: paymentStatus === 'paid'
                          ? '2px solid #FF7A00'
                          : '1px solid #E5E5E5',
                        borderRadius: '6px',
                        background: paymentStatus === 'paid'
                          ? '#FFF4E8'
                          : '#FFFFFF',
                        color: paymentStatus === 'paid'
                          ? '#FF7A00'
                          : '#4B4B4B',
                        fontSize: '13px',
                        fontWeight: paymentStatus === 'paid' ? '600' : '500',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      Paid Now
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentStatus('due');
                        setPaymentAmount('0');
                      }}
                      style={{
                        flex: 1,
                        padding: '10px',
                        border: paymentStatus === 'due'
                          ? '2px solid #F59E0B'
                          : '1px solid #E5E5E5',
                        borderRadius: '6px',
                        background: paymentStatus === 'due'
                          ? '#FEF3C7'
                          : '#FFFFFF',
                        color: paymentStatus === 'due'
                          ? '#F59E0B'
                          : '#4B4B4B',
                        fontSize: '13px',
                        fontWeight: paymentStatus === 'due' ? '600' : '500',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      Mark as Due
                    </button>
                  </div>
                </div>

                {/* Due Date Selection (shown when payment status is 'due') */}
                {paymentStatus === 'due' && (
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Due Date *</label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      min={new Date().toISOString().split('T')[0]}
                      required={paymentStatus === 'due'}
                      style={{
                        ...styles.input,
                        borderColor: '#F59E0B'
                      }}
                    />
                  </div>
                )}

                <div style={styles.inputGroup}>
                  <label style={styles.label}>{paymentStatus === 'due' ? 'Amount paid at this time' : `Payment Amount ${paymentStatus === 'paid' ? '*' : ''}`}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    style={styles.input}
                    required={paymentStatus === 'paid'}
                    max={selectedJobForPayment.balanceDue}
                    placeholder={paymentStatus === 'due' ? '0' : '0.00'}
                  />
                  {paymentStatus === 'due' && (
                    <>
                      <div style={{ fontSize: '11px', color: '#F59E0B', marginTop: '4px' }}>
                        Payment will be marked as due.
                      </div>
                      <div style={{ fontSize: '11px', fontWeight: '600', color: '#EF4444', marginTop: '4px' }}>
                        Amount due (to pay later): {formatMoney((selectedJobForPayment.balanceDue || 0) - (parseFloat(paymentAmount) || 0))}
                      </div>
                    </>
                  )}
                </div>

                <div style={styles.inputGroup}>
                  <label style={styles.label}>Payment Method *</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    style={styles.input}
                    required
                  >
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>

                <div style={styles.inputGroup}>
                  <label style={styles.label}>Notes (Optional)</label>
                  <textarea
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                    style={{ ...styles.input, minHeight: '60px', resize: 'vertical' }}
                    placeholder="Add any notes about this payment..."
                  />
                </div>
              </div>

              <div className="crm-modal-footer" style={styles.formActions}>
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  style={styles.secondaryButton}
                  disabled={processingPayment}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.primaryButton}
                  disabled={processingPayment}
                >
                  {processingPayment ? 'Processing...' : 'Complete Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CASH RECONCILIATION MODAL */}
      {showReconciliationModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <ModalHeader
              variant="bordered"
              title="Daily Cash Reconciliation"
              onBack={() => {
                setShowReconciliationModal(false);
                setCashCollected('');
                setCashReconciliationLocationId('');
                setCashReconciliationNotes('');
                setCashFromInvoices(0);
                setCashReconciliationData(null);
              }}
            />

            <form onSubmit={handleSubmitCashReconciliation}>
              <div style={styles.modalBody}>
                <p style={{ fontSize: '13px', color: '#6B7280', marginBottom: '16px', lineHeight: 1.5 }}>
                  Reconcile daily cash in hand with cash payments from invoices. Select a location and date, load invoice cash, then enter actual cash collected.
                </p>

                {/* Location * */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Location *</label>
                  <select
                    value={cashReconciliationLocationId}
                    onChange={(e) => {
                      setCashReconciliationLocationId(e.target.value);
                      setCashReconciliationData(null);
                      setCashFromInvoices(0);
                    }}
                    style={styles.input}
                    required
                    disabled={loadingLocations}
                  >
                    <option value="">Select a location</option>
                    {locations.map(location => (
                      <option key={location.id} value={location.id}>
                        {location.name} {location.branch_code ? `(${location.branch_code})` : ''}
                      </option>
                    ))}
                  </select>
                  {loadingLocations && (
                    <CrmSkeleton name="tier1-billing-locations" loading layout="tier1-inline-bar">
                      <div style={{ minHeight: 40, width: "100%", marginTop: 8 }} />
                    </CrmSkeleton>
                  )}
                </div>

                {/* Date * */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Date *</label>
                  <input
                    type="date"
                    value={cashReconciliationDate}
                    onChange={(e) => {
                      setCashReconciliationDate(e.target.value);
                      setCashReconciliationData(null);
                      setCashFromInvoices(0);
                    }}
                    style={styles.input}
                    required
                    max={new Date().toISOString().split('T')[0]}
                  />
                </div>

                {/* Load Cash from Invoices */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Cash from invoices (payment method: Cash)</label>
                  <button
                    type="button"
                    onClick={fetchCashReconciliation}
                    disabled={loadingCashReconciliation || !cashReconciliationDate || !cashReconciliationLocationId}
                    style={{
                      ...styles.secondaryButton,
                      alignSelf: 'flex-start',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    {loadingCashReconciliation ? (
                      <div style={styles.spinner} aria-hidden />
                    ) : (
                      <>
                        <FiRefreshCw size={14} />
                        Load Cash from Invoices
                      </>
                    )}
                  </button>
                  <small style={{ color: '#6B7280', fontSize: '12px', marginTop: '6px', display: 'block' }}>
                    Fetches total cash received via invoices for the selected date.
                  </small>
                </div>

                {/* Cash from Invoices Display — show when loaded (including ₹0) */}
                {cashReconciliationData !== null && (
                  <div style={{
                    background: cashFromInvoices > 0 ? '#F0FDF4' : '#F9FAFB',
                    border: `1px solid ${cashFromInvoices > 0 ? '#86EFAC' : '#E5E7EB'}`,
                    borderRadius: '8px',
                    padding: '16px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: '12px', color: cashFromInvoices > 0 ? '#166534' : '#6B7280', fontWeight: 600, marginBottom: '4px' }}>
                          Total Cash from Invoices
                        </div>
                        <div style={{ fontSize: '24px', fontWeight: 700, color: cashFromInvoices > 0 ? '#166534' : '#374151' }}>
                          {formatMoney(cashFromInvoices || 0)}
                        </div>
                        <div style={{ fontSize: '11px', color: cashFromInvoices > 0 ? '#166534' : '#6B7280', marginTop: '4px' }}>
                          {cashReconciliationData?.paymentCount ?? 0} payment(s) found
                        </div>
                      </div>
                      {cashFromInvoices > 0 ? <FiCheckCircle size={32} color="#16A34A" /> : null}
                    </div>
                  </div>
                )}

                {/* Cash Collected (Cash in Hand) * */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Cash Collected (Cash in Hand) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashCollected}
                    onChange={(e) => setCashCollected(e.target.value)}
                    style={styles.input}
                    placeholder="0"
                    required
                  />
                  <small style={{ color: '#6B7280', fontSize: '12px', marginTop: '4px' }}>
                    Enter the actual cash amount collected at the end of the day.
                  </small>
                </div>

                {/* Discrepancy — show when we have both loaded cash and cash collected */}
                {cashReconciliationData !== null && cashCollected !== '' && !isNaN(parseFloat(cashCollected)) && (
                  <div style={{
                    background: Math.abs(parseFloat(cashCollected) - (cashFromInvoices || 0)) > 10
                      ? '#FEF2F2'
                      : '#F0FDF4',
                    border: `1px solid ${Math.abs(parseFloat(cashCollected) - (cashFromInvoices || 0)) > 10 ? '#FCA5A5' : '#86EFAC'}`,
                    borderRadius: '8px',
                    padding: '16px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{
                          fontSize: '12px',
                          color: Math.abs(parseFloat(cashCollected) - (cashFromInvoices || 0)) > 10 ? '#991B1B' : '#166534',
                          fontWeight: 600,
                          marginBottom: '4px'
                        }}>
                          Discrepancy
                        </div>
                        <div style={{
                          fontSize: '24px',
                          fontWeight: 700,
                          color: Math.abs(parseFloat(cashCollected) - (cashFromInvoices || 0)) > 10 ? '#DC2626' : '#16A34A'
                        }}>
                          {formatMoney(Math.abs(parseFloat(cashCollected) - (cashFromInvoices || 0)))}
                        </div>
                        {Math.abs(parseFloat(cashCollected) - (cashFromInvoices || 0)) > 10 && (
                          <div style={{ fontSize: '11px', color: '#DC2626', marginTop: '4px', fontWeight: 600 }}>
                            Discrepancy exceeds {getCurrSym()}10 — an alert will be sent to Tier 1 and Tier 2.
                          </div>
                        )}
                      </div>
                      {Math.abs(parseFloat(cashCollected) - (cashFromInvoices || 0)) > 10 ? (
                        <FiAlertCircle size={32} color="#DC2626" />
                      ) : (
                        <FiCheckCircle size={32} color="#16A34A" />
                      )}
                    </div>
                  </div>
                )}

                {/* Notes (Optional) */}
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Notes (Optional)</label>
                  <textarea
                    value={cashReconciliationNotes}
                    onChange={(e) => setCashReconciliationNotes(e.target.value)}
                    style={{ ...styles.input, minHeight: '80px', resize: 'vertical' }}
                    placeholder="Add any notes about the cash reconciliation..."
                  />
                </div>
              </div>

              <div className="crm-modal-footer" style={styles.formActions}>
                <button
                  type="button"
                  onClick={() => {
                    setShowReconciliationModal(false);
                    setCashCollected('');
                    setCashReconciliationNotes('');
                    setCashReconciliationData(null);
                  }}
                  style={styles.secondaryButton}
                  disabled={submittingCashReconciliation}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    ...styles.primaryButton,
                    opacity: submittingCashReconciliation ? 0.6 : 1,
                    cursor: submittingCashReconciliation ? 'not-allowed' : 'pointer'
                  }}
                  disabled={submittingCashReconciliation || !cashCollected || !cashReconciliationDate || !cashReconciliationLocationId}
                >
                  {submittingCashReconciliation ? 'Submitting...' : 'Submit Reconciliation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        
        ::-webkit-scrollbar { 
          display: none;
        }
        
        * {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
      `}</style>
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={() => setConfirmationModal({ ...confirmationModal, isOpen: false })}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={confirmationModal.onConfirm}
        type={confirmationModal.type}
      />
    </div>
  );
}

const styles = {
  container: {
    background: '#F9FAFB',
    minHeight: '100vh',
    fontFamily: 'system-ui, -apple-system, sans-serif'
  },
  header: {
    background: '#FFFFFF',
    borderRadius: 8,
    padding: "12px 16px",
    marginBottom: 12,
    border: '1px solid #E5E5E5'
  },
  title: {
    fontSize: 18,
    fontWeight: 700,
    color: '#1A1A1A',
    margin: 0,
    marginBottom: 2
  },
  subtitle: {
    fontSize: 11,
    color: '#4B4B4B',
    margin: 0,
    fontWeight: 500
  },
  tabs: {
    display: 'flex',
    gap: '0.5rem',
    marginBottom: '12px',
    borderBottom: '1px solid #E5E5E5'
  },
  tab: {
    padding: '0.5rem 1rem',
    background: 'none',
    border: 'none',
    borderBottom: '2px solid transparent',
    fontWeight: 600,
    color: '#4B4B4B',
    cursor: 'pointer',
    transition: 'all 0.2s',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    fontSize: '13px'
  },
  activeTab: {
    color: '#FF7A00',
    borderBottom: '2px solid #FF7A00'
  },
  tabActiveRefund: {
    background: 'linear-gradient(135deg, #EF4444, #DC2626)',
    color: '#FFFFFF',
    border: 'none'
  },
  badge: {
    background: '#FF7A00',
    color: '#FFFFFF',
    padding: '2px 8px',
    borderRadius: '12px',
    fontSize: '11px',
    fontWeight: '700',
    marginLeft: '4px'
  },
  badgeRefund: {
    background: '#EF4444',
    color: '#FFFFFF',
    padding: '2px 8px',
    borderRadius: '12px',
    fontSize: '11px',
    fontWeight: '700',
    marginLeft: '4px'
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '12px',
    marginBottom: '16px'
  },
  statCard: {
    background: '#FFFFFF',
    borderRadius: '8px',
    border: '1px solid #E5E5E5',
    padding: '16px',
    cursor: 'pointer',
    transition: 'all 0.3s ease'
  },
  statContent: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  statValue: {
    fontSize: '24px',
    fontWeight: '700',
    lineHeight: '1'
  },
  statLabel: {
    fontSize: '13px',
    color: '#6B7280',
    marginTop: '4px',
    fontWeight: '500'
  },
  statIcon: {
    width: '44px',
    height: '44px',
    borderRadius: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '18px'
  },
  section: {
    minHeight: '400px'
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    background: '#f9f9f9',
    borderBottom: '1px solid #E5E5E5'
  },
  sectionTitle: {
    fontSize: '16px',
    color: '#1A1A1A',
    margin: 0,
    fontWeight: '700'
  },
  sectionSubtitle: {
    fontSize: '13px',
    color: '#6B7280',
    margin: '4px 0 0 0'
  },
  addButton: {
    background: '#FF7A00',
    color: '#fff',
    padding: '6px 12px',
    borderRadius: '6px',
    border: 'none',
    fontWeight: 500,
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    cursor: 'pointer',
    fontSize: '12px',
    transition: 'all 0.2s ease',
    height: '34px',
    textDecoration: 'none'
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap'
  },
  searchContainer: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center'
  },
  searchIcon: {
    position: 'absolute',
    left: '12px',
    color: '#6B7280',
    pointerEvents: 'none'
  },
  searchInput: {
    paddingLeft: '36px',
    width: '250px',
    height: '34px',
    padding: '6px 12px 6px 36px',
    borderRadius: '6px',
    border: '1px solid #E5E5E5',
    fontSize: '13px',
    background: '#F9FAFB',
    outline: 'none'
  },
  select: {
    padding: '6px 12px',
    borderRadius: '6px',
    border: '1px solid #E5E5E5',
    fontSize: '13px',
    background: '#F9FAFB',
    height: '34px',
    minWidth: '140px',
    outline: 'none',
    cursor: 'pointer'
  },
  tableContainer: {
    overflowX: 'auto',
    background: '#FFFFFF'
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    minWidth: '800px'
  },
  tableHeader: {
    background: '#F9FAFB',
    position: 'sticky',
    top: 0,
    zIndex: 1
  },
  th: {
    textAlign: 'left',
    padding: '12px 16px',
    fontSize: '13px',
    color: '#4B4B4B',
    fontWeight: '600',
    borderBottom: '1px solid #E5E5E5'
  },
  tr: {
    borderBottom: '1px solid #E5E5E5',
    transition: 'background 0.15s ease'
  },
  td: {
    padding: '12px 16px',
    fontSize: '13px',
    color: '#1A1A1A',
    verticalAlign: 'middle'
  },
  noData: {
    padding: '40px',
    textAlign: 'center',
    color: '#6B7280',
    fontSize: '14px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '8px'
  },
  completePaymentButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 12px',
    background: '#10B981',
    color: '#FFFFFF',
    border: 'none',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  refundButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 12px',
    background: '#EF4444',
    color: '#FFFFFF',
    border: 'none',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  refundButtonModal: {
    background: '#EF4444',
    color: '#FFFFFF',
    padding: '8px 16px',
    borderRadius: '6px',
    border: 'none',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '13px',
    transition: 'all 0.2s ease'
  },
  refundedBadge: {
    padding: '2px 6px',
    background: '#FEE2E2',
    color: '#991B1B',
    borderRadius: '4px',
    fontSize: '10px',
    fontWeight: '700'
  },
  downloadButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '6px',
    background: '#3B82F6',
    color: '#FFFFFF',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  downloadRefundButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    padding: '6px 10px',
    background: '#991B1B',
    color: '#FFFFFF',
    border: 'none',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100vh',
    background: '#F9FAFB'
  },
  spinner: {
    width: '32px',
    height: '32px',
    border: '3px solid #E5E5E5',
    borderTop: '3px solid #FF7A00',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite'
  },
  loadingText: {
    marginTop: '12px',
    color: '#6B7280',
    fontSize: '13px'
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0,0,0,0.4)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999
  },
  modal: {
    background: '#FFFFFF',
    borderRadius: '8px',
    width: '90%',
    maxWidth: '500px',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 8px 24px rgba(0,0,0,0.2)'
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    borderBottom: '1px solid #E5E5E5'
  },
  modalTitle: {
    fontSize: '16px',
    fontWeight: '700',
    color: '#1A1A1A',
    margin: 0
  },
  closeBtn: {
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    color: '#6B7280',
    padding: '4px'
  },
  modalBody: {
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px'
  },
  jobInfo: {
    background: '#F9FAFB',
    padding: '12px',
    borderRadius: '6px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px'
  },
  jobInfoRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  jobInfoLabel: {
    fontSize: '13px',
    color: '#6B7280'
  },
  inputGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px'
  },
  label: {
    fontSize: '13px',
    fontWeight: '600',
    color: '#1A1A1A'
  },
  input: {
    padding: '8px 12px',
    borderRadius: '6px',
    border: '1px solid #E5E5E5',
    fontSize: '13px',
    background: '#F9FAFB',
    outline: 'none',
    fontFamily: 'inherit'
  },
  formActions: {
    display: 'flex',
    gap: '8px',
    justifyContent: 'center',
    padding: '16px 20px',
    borderTop: '1px solid #E5E5E5'
  },
  secondaryButton: {
    padding: '8px 16px',
    background: '#FFFFFF',
    color: '#6B7280',
    border: '1px solid #E5E5E5',
    borderRadius: '6px',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.2s ease'
  },
  primaryButton: {
    background: '#FF7A00',
    color: '#FFFFFF',
    padding: '8px 16px',
    borderRadius: '6px',
    border: 'none',
    fontWeight: '600',
    cursor: 'pointer',
    fontSize: '13px'
  }
};
