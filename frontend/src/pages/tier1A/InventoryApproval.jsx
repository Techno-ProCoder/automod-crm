import React, { useEffect, useState } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import { useNavigate } from "react-router-dom";
import { Package, Truck, ArrowLeft, Calendar, DollarSign, CheckCircle, RefreshCw, AlertCircle } from "lucide-react";
import axios from "axios";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Color Scheme matching tier1 dashboard
const COLORS = {
	background: "#FFFFFF",
	title: "#1A1A1A",
	body: "#4B4B4B",
	cards: "#F9F9F9",
	border: "#E5E5E5",
	primaryButton: "#FF7A00",
	primaryButtonText: "#FFFFFF",
	secondaryButton: "#FFFFFF",
	secondaryBorder: "#FF7A00",
	hover: "#E56B00",
	disabled: "#E0E0E0",
	tableHeader: "#2E2E2E",
	tableHeaderText: "#FFFFFF",
	tableRowHover: "#F5F5F5",
	graph1: "#FF7A00",
	graph2: "#8A8A8A",
	graph3: "#10B981",
	graph4: "#FFA94D",
	icon: "#2E2E2E",
	success: "#C3F8F2",
	cancelled: "#FF5757",
	positive: "#10B981",
	negative: "#EF4444"
};

const cardBase = {
	background: COLORS.cards,
	backdropFilter: "blur(10px)",
	borderRadius: "6px",
	border: `1px solid ${COLORS.border}`,
	boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
	padding: "0.6rem",
	transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
	cursor: "default",
	display: "flex",
	flexDirection: "column",
	minWidth: 0,
};

const cardHoverStyle = {
	transform: "translateY(-1px)",
	boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
	borderColor: COLORS.graph1,
};

const cardLeaveStyle = {
	transform: "translateY(0)",
	boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
	borderColor: COLORS.border,
};

export default function Tier1AInventoryApproval() {
	const { formatMoney } = useCompanyLocale();
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [purchaseOrders, setPurchaseOrders] = useState([]);
	const [transfers, setTransfers] = useState([]);
	const [submittingIds, setSubmittingIds] = useState({ po: {}, tr: {} });
	const navigate = useNavigate();
	const [confirmationModal, setConfirmationModal] = useState({
		isOpen: false,
		title: "",
		message: "",
		onConfirm: null,
		type: "danger" // Default type
	});

	useEffect(() => {
		fetchData();
	}, []);

	const fetchData = async (opts = {}) => {
		try {
			if (!opts?.silent) setLoading(true);
			setError("");
			const token = localStorage.getItem("accessToken");
			const headers = { Authorization: `Bearer ${token}` };
			const [poRes, trRes] = await Promise.all([
				axios.get(`${API_URL}/tier1a/purchase-orders?status=pending_tier1a,approved_tier1`, { headers }),
				axios.get(`${API_URL}/tier1a/stock-transfers?status=approved_tier1`, { headers })
			]);
			if (poRes.data?.success) setPurchaseOrders(poRes.data.purchase_orders || []);
			if (trRes.data?.success) setTransfers(trRes.data.transfers || []);
		} catch (err) {
			console.error("Error fetching approvals:", err);
			setError(err.response?.data?.message || "Failed to fetch pending approvals");
		} finally {
			setLoading(false);
		}
	};

	const finalizePO = (poId) => {
		setConfirmationModal({
			isOpen: true,
			title: "Finalize Purchase Order",
			message: "Are you sure you want to finalize this purchase order approval? This will mark it as fully approved.",
			type: "info",
			onConfirm: async () => {
				try {
					setSubmittingIds((s) => ({ ...s, po: { ...s.po, [poId]: true } }));
					const token = localStorage.getItem("accessToken");
					await axios.post(
						`${API_URL}/tier1a/purchase-orders/${poId}/finalize`,
						{},
						{ headers: { Authorization: `Bearer ${token}` } }
					);
					await fetchData();
					showSuccess("Success", "Purchase order finalized successfully!");
				} catch (err) {
					console.error("Error finalizing PO:", err);
					showError("Error", err.response?.data?.message || "Failed to finalize purchase order");
				} finally {
					setSubmittingIds((s) => ({ ...s, po: { ...s.po, [poId]: false } }));
					setConfirmationModal(prev => ({ ...prev, isOpen: false }));
				}
			}
		});
	};

	const finalizeTransfer = (transferId) => {
		setConfirmationModal({
			isOpen: true,
			title: "Finalize Stock Transfer",
			message: "Are you sure you want to finalize this stock transfer approval? This will mark it as fully approved.",
			type: "info",
			onConfirm: async () => {
				try {
					setSubmittingIds((s) => ({ ...s, tr: { ...s.tr, [transferId]: true } }));
					const token = localStorage.getItem("accessToken");
					await axios.post(
						`${API_URL}/tier1a/stock-transfers/${transferId}/finalize`,
						{},
						{ headers: { Authorization: `Bearer ${token}` } }
					);
					await fetchData();
					showSuccess("Success", "Stock transfer finalized successfully!");
				} catch (err) {
					console.error("Error finalizing transfer:", err);
					showError("Error", err.response?.data?.message || "Failed to finalize transfer");
				} finally {
					setSubmittingIds((s) => ({ ...s, tr: { ...s.tr, [transferId]: false } }));
					setConfirmationModal(prev => ({ ...prev, isOpen: false }));
				}
			}
		});
	};
  useLiveRefresh(fetchData, { interval: REFRESH_INTERVALS.STANDARD });


	if (loading) {
		return (
			<CrmSkeleton name="tier1a-inventory-approval" loading layout="tier1a-inventory-approval">
				<div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
			</CrmSkeleton>
		);
	}

	const formatDate = (dateString) => {
		if (!dateString) return 'N/A';
		return new Date(dateString).toLocaleDateString('en-US', {
			year: 'numeric',
			month: 'short',
			day: 'numeric'
		});
	};

	const formatCurrency = (amount) => formatMoney(amount, { minimumFractionDigits: 0 });

	return (
		<div
			style={{
				padding: "0.4rem",
				fontFamily: "Inter, system-ui, sans-serif",
				background: COLORS.background,
				minHeight: "calc(100vh - 64px)",
				display: "flex",
				flexDirection: "column",
				gap: "0.4rem",
				minWidth: 0,
			}}
		>
			<style>
				{`
				*::-webkit-scrollbar{width:0;height:0}
				@keyframes fadeInUp{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}
				@keyframes cardFadeUp {
					from { transform: translateY(20px); opacity: 0; }
					to { transform: translateY(0); opacity: 1; }
				}
				@keyframes fadeIn {
					from { opacity: 0; transform: translateY(6px); }
					to { opacity: 1; transform: translateY(0); }
				}
				`}
			</style>

			{/* Header */}
			<div style={{ marginBottom: "0.1rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.4rem" }}>
				<div>
					<h1 className="crm-page-header__title">
						Inventory Approvals
					</h1>
					<p className="crm-page-header__subtitle">
						Review and finalize purchase orders and stock transfers
					</p>
				</div>
				<div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
					<button
						onClick={fetchData}
						disabled={loading}
						style={{
							background: COLORS.secondaryButton,
							color: COLORS.title,
							border: `1px solid ${COLORS.border}`,
							padding: "0.5rem 0.8rem",
							borderRadius: "6px",
							fontWeight: 600,
							fontSize: "0.75rem",
							cursor: loading ? "not-allowed" : "pointer",
							transition: "all 0.2s ease",
							display: "flex",
							alignItems: "center",
							gap: "0.3rem",
							opacity: loading ? 0.5 : 1,
						}}
						onMouseEnter={(e) => {
							if (!loading) {
								e.currentTarget.style.background = COLORS.tableRowHover;
								e.currentTarget.style.transform = "translateY(-1px)";
							}
						}}
						onMouseLeave={(e) => {
							if (!loading) {
								e.currentTarget.style.background = COLORS.secondaryButton;
								e.currentTarget.style.transform = "translateY(0)";
							}
						}}
					>
						<RefreshCw size={14} style={{ animation: loading ? "spin 1s linear infinite" : "none" }} />
						Refresh
					</button>
					<button
						onClick={() => navigate("/tier1a/dashboard")}
						style={{
							background: COLORS.secondaryButton,
							color: COLORS.title,
							border: `1px solid ${COLORS.border}`,
							padding: "0.5rem 0.8rem",
							borderRadius: "6px",
							fontWeight: 600,
							fontSize: "0.75rem",
							cursor: "pointer",
							transition: "all 0.2s ease",
							display: "flex",
							alignItems: "center",
							gap: "0.3rem",
						}}
						onMouseEnter={(e) => {
							e.currentTarget.style.background = COLORS.tableRowHover;
							e.currentTarget.style.transform = "translateY(-1px)";
						}}
						onMouseLeave={(e) => {
							e.currentTarget.style.background = COLORS.secondaryButton;
							e.currentTarget.style.transform = "translateY(0)";
						}}
					>
						<ArrowLeft size={14} />
						Back to Dashboard
					</button>
				</div>
			</div>

			{/* Error Message */}
			{error && (
				<div
					style={{
						padding: "0.6rem",
						background: "#FEF2F2",
						border: `1px solid #FECACA`,
						borderRadius: "6px",
						display: "flex",
						alignItems: "center",
						gap: "0.5rem",
						marginBottom: "0.4rem",
					}}
				>
					<AlertCircle size={16} color="#DC2626" />
					<div>
						<p style={{ fontSize: "0.75rem", fontWeight: 600, color: "#991B1B", margin: 0 }}>Error</p>
						<p style={{ fontSize: "0.7rem", color: "#DC2626", margin: "0.1rem 0 0 0" }}>{error}</p>
					</div>
				</div>
			)}

			{/* Stats Cards */}
			<div
				style={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
					gap: "0.4rem",
					marginBottom: "0.4rem",
				}}
			>
				{[{ icon: Package, title: "Pending Purchase Orders", val: purchaseOrders.length, color: COLORS.graph1 },
				{ icon: Truck, title: "Pending Stock Transfers", val: transfers.length, color: COLORS.graph3 }].map((s, i) => (
					<div
						key={i}
						style={{
							...cardBase,
							height: "auto",
							padding: "0.5rem",
							transform: "translateY(20px)",
							opacity: 0,
							animation: `cardFadeUp 0.8s cubic-bezier(0.25, 1, 0.5, 1) forwards ${i * 0.1}s`,
						}}
						onMouseEnter={(e) => {
							Object.assign(e.currentTarget.style, cardHoverStyle);
						}}
						onMouseLeave={(e) => {
							Object.assign(e.currentTarget.style, cardLeaveStyle);
						}}
					>
						<div style={{ display: "flex", alignItems: "center", marginBottom: "0.4rem" }}>
							<div
								style={{
									position: "relative",
									padding: "0.3rem",
									background: `linear-gradient(135deg, ${s.color}, ${COLORS.hover})`,
									width: "1rem",
									height: "1rem",
									borderRadius: "50%",
									boxShadow: `0 1px 4px rgba(255, 122, 0, 0.3)`,
								}}
							>
								<s.icon
									size={10}
									color="white"
									style={{
										position: "absolute",
										top: "50%",
										left: "50%",
										transform: "translate(-50%, -50%)",
									}}
								/>
							</div>
							<div
								style={{
									marginLeft: "0.4rem",
									color: COLORS.title,
									fontSize: "0.75rem",
									fontWeight: 600,
									letterSpacing: "-0.02em",
									flex: 1,
								}}
							>
								{s.title}
							</div>
						</div>
						<div>
							<p
								style={{
									margin: "0.1rem 0",
									color: COLORS.title,
									fontSize: "1.1rem",
									fontWeight: 700,
									textAlign: "left",
									letterSpacing: "-0.02em",
									opacity: 0,
									animation: "fadeIn 0.8s ease forwards 0.3s",
								}}
							>
								{s.val}
							</p>
						</div>
					</div>
				))}
			</div>

			{/* Content Grid */}
			<div
				style={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))",
					gap: "0.4rem",
					flex: 1,
					minWidth: 0,
				}}
			>
				{/* Purchase Orders Section */}
				<div
					style={{
						...cardBase,
						animation: "fadeInUp 0.6s ease 0.2s both"
					}}
					onMouseEnter={(e) => {
						Object.assign(e.currentTarget.style, cardHoverStyle);
					}}
					onMouseLeave={(e) => {
						Object.assign(e.currentTarget.style, cardLeaveStyle);
					}}
				>
					<div style={{ marginBottom: "0.5rem", paddingBottom: "0.5rem", borderBottom: `1px solid ${COLORS.border}` }}>
						<div style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem", color: COLORS.title, letterSpacing: "-0.01em", display: "flex", alignItems: "center", gap: "0.3rem" }}>
							<Package size={12} color={COLORS.icon} />
							Purchase Orders Awaiting Finalization
						</div>
						<p style={{ fontSize: "0.65rem", color: COLORS.body, margin: 0 }}>
							{purchaseOrders.length} order{purchaseOrders.length !== 1 ? 's' : ''} pending
						</p>
					</div>
					<div style={{ flex: 1, overflowY: "auto", scrollbarWidth: "none", msOverflowStyle: "none", minWidth: 0 }}>
						{purchaseOrders.length === 0 ? (
							<div style={{ padding: "1.5rem 0.3rem", textAlign: "center" }}>
								<Package size={32} color={COLORS.border} style={{ margin: "0 auto 0.5rem" }} />
								<p style={{ fontSize: "0.75rem", color: COLORS.body, fontWeight: 600, margin: 0 }}>No purchase orders pending</p>
								<p style={{ fontSize: "0.65rem", color: COLORS.body, margin: "0.2rem 0 0 0", opacity: 0.7 }}>All purchase orders have been finalized</p>
							</div>
						) : (
							<div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", minWidth: 0 }}>
								{purchaseOrders.map((po, idx) => (
									<div
										key={po.id}
										style={{
											padding: "0.5rem",
											background: idx === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent",
											borderRadius: "4px",
											border: `1px solid ${COLORS.border}`,
											transition: "all 0.2s ease",
											minWidth: 0,
										}}
										onMouseEnter={(e) => {
											e.currentTarget.style.background = `rgba(255, 122, 0, 0.08)`;
											e.currentTarget.style.borderColor = COLORS.graph1;
										}}
										onMouseLeave={(e) => {
											e.currentTarget.style.background = idx === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent";
											e.currentTarget.style.borderColor = COLORS.border;
										}}
									>
										<div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem", marginBottom: "0.4rem", minWidth: 0 }}>
											<div style={{ flex: 1, minWidth: 0 }}>
												<div style={{ display: "flex", alignItems: "center", gap: "0.3rem", marginBottom: "0.3rem", flexWrap: "wrap" }}>
													<span style={{ fontSize: "0.7rem", fontWeight: 700, color: COLORS.title }}>PO #{po.id?.substring(0, 8) || po.id}</span>
													<span style={{ 
													fontSize: "0.55rem", padding: "0.15rem 0.3rem", borderRadius: "3px", fontWeight: 700, 
													background: po.status === 'pending_tier1a' ? "#FEE2E2" : "#FEF3C7", 
													color: po.status === 'pending_tier1a' ? "#991B1B" : "#92400E" 
												}}>
													{po.status === 'pending_tier1a' ? 'Pending Approval' : 'Awaiting Finalization'}
												</span>
												{po.source_warehouse_id && (
													<span style={{ fontSize: "0.55rem", padding: "0.15rem 0.3rem", borderRadius: "3px", fontWeight: 600, background: "#EDE9FE", color: "#5B21B6" }}>
														Warehouse PO
													</span>
												)}
												</div>
												<div style={{ display: "flex", flexDirection: "column", gap: "0.2rem", fontSize: "0.65rem", color: COLORS.body }}>
													<div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
														<span style={{ fontWeight: 600 }}>Vendor:</span>
														<span>{po.vendors?.name || 'N/A'}</span>
													</div>
													<div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
														<Package size={10} color={COLORS.body} />
														<span>{po.po_items?.length || 0} item{(po.po_items?.length || 0) !== 1 ? 's' : ''}</span>
													</div>
													<div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
														<DollarSign size={10} color={COLORS.body} />
														<span style={{ fontWeight: 700, color: COLORS.title }}>{formatCurrency(po.total)}</span>
													</div>
													{po.expected_date && (
														<div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
															<Calendar size={10} color={COLORS.body} />
															<span>Expected: {formatDate(po.expected_date)}</span>
														</div>
													)}
												</div>
											</div>
											<button
												onClick={() => finalizePO(po.id)}
												disabled={!!submittingIds.po[po.id]}
												style={{
													background: COLORS.graph3,
													color: "white",
													border: "none",
													padding: "0.4rem 0.6rem",
													borderRadius: "6px",
													fontWeight: 600,
													fontSize: "0.7rem",
													cursor: submittingIds.po[po.id] ? "not-allowed" : "pointer",
													transition: "all 0.2s ease",
													display: "flex",
													alignItems: "center",
													gap: "0.3rem",
													opacity: submittingIds.po[po.id] ? 0.6 : 1,
													whiteSpace: "nowrap",
													flexShrink: 0,
												}}
												onMouseEnter={(e) => {
													if (!submittingIds.po[po.id]) {
														e.currentTarget.style.background = "#059669";
														e.currentTarget.style.transform = "translateY(-1px)";
													}
												}}
												onMouseLeave={(e) => {
													if (!submittingIds.po[po.id]) {
														e.currentTarget.style.background = COLORS.graph3;
														e.currentTarget.style.transform = "translateY(0)";
													}
												}}
											>
												<CheckCircle size={12} />
												{submittingIds.po[po.id] ? "Finalizing..." : "Finalize"}
											</button>
										</div>
									</div>
								))}
							</div>
						)}
					</div>
				</div>

				{/* Stock Transfers Section */}
				<div
					style={{
						...cardBase,
						animation: "fadeInUp 0.6s ease 0.3s both"
					}}
					onMouseEnter={(e) => {
						Object.assign(e.currentTarget.style, cardHoverStyle);
					}}
					onMouseLeave={(e) => {
						Object.assign(e.currentTarget.style, cardLeaveStyle);
					}}
				>
					<div style={{ marginBottom: "0.5rem", paddingBottom: "0.5rem", borderBottom: `1px solid ${COLORS.border}` }}>
						<div style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem", color: COLORS.title, letterSpacing: "-0.01em", display: "flex", alignItems: "center", gap: "0.3rem" }}>
							<Truck size={12} color={COLORS.icon} />
							Stock Transfers Awaiting Finalization
						</div>
						<p style={{ fontSize: "0.65rem", color: COLORS.body, margin: 0 }}>
							{transfers.length} transfer{transfers.length !== 1 ? 's' : ''} pending
						</p>
					</div>
					<div style={{ flex: 1, overflowY: "auto", scrollbarWidth: "none", msOverflowStyle: "none", minWidth: 0 }}>
						{transfers.length === 0 ? (
							<div style={{ padding: "1.5rem 0.3rem", textAlign: "center" }}>
								<Truck size={32} color={COLORS.border} style={{ margin: "0 auto 0.5rem" }} />
								<p style={{ fontSize: "0.75rem", color: COLORS.body, fontWeight: 600, margin: 0 }}>No stock transfers pending</p>
								<p style={{ fontSize: "0.65rem", color: COLORS.body, margin: "0.2rem 0 0 0", opacity: 0.7 }}>All stock transfers have been finalized</p>
							</div>
						) : (
							<div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", minWidth: 0 }}>
								{transfers.map((tr, idx) => (
									<div
										key={tr.id}
										style={{
											padding: "0.5rem",
											background: idx === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent",
											borderRadius: "4px",
											border: `1px solid ${COLORS.border}`,
											transition: "all 0.2s ease",
											minWidth: 0,
										}}
										onMouseEnter={(e) => {
											e.currentTarget.style.background = `rgba(255, 122, 0, 0.08)`;
											e.currentTarget.style.borderColor = COLORS.graph1;
										}}
										onMouseLeave={(e) => {
											e.currentTarget.style.background = idx === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent";
											e.currentTarget.style.borderColor = COLORS.border;
										}}
									>
										<div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem", marginBottom: "0.4rem", minWidth: 0 }}>
											<div style={{ flex: 1, minWidth: 0 }}>
												<div style={{ display: "flex", alignItems: "center", gap: "0.3rem", marginBottom: "0.3rem", flexWrap: "wrap" }}>
													<span style={{ fontSize: "0.7rem", fontWeight: 700, color: COLORS.title }}>Transfer #{tr.id?.substring(0, 8) || tr.id}</span>
													<span style={{ fontSize: "0.55rem", padding: "0.15rem 0.3rem", borderRadius: "3px", fontWeight: 700, background: "#FEF3C7", color: "#92400E" }}>
														Awaiting Finalization
													</span>
												</div>
												<div style={{ display: "flex", flexDirection: "column", gap: "0.2rem", fontSize: "0.65rem", color: COLORS.body }}>
													<div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
														<span style={{ fontWeight: 600 }}>SKU:</span>
														<span>{tr.skus?.code || tr.sku_id} - {tr.skus?.name || 'N/A'}</span>
													</div>
													<div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
														<span style={{ fontWeight: 600 }}>Quantity:</span>
														<span style={{ fontWeight: 700, color: COLORS.title }}>{tr.qty}</span>
													</div>
													<div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
														<Truck size={10} color={COLORS.body} />
														<span>
															{tr.from_location?.name || tr.from_location_id} → {tr.to_location?.name || tr.to_location_id}
														</span>
													</div>
													{tr.created_at && (
														<div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
															<Calendar size={10} color={COLORS.body} />
															<span>Created: {formatDate(tr.created_at)}</span>
														</div>
													)}
												</div>
											</div>
											<button
												onClick={() => finalizeTransfer(tr.id)}
												disabled={!!submittingIds.tr[tr.id]}
												style={{
													background: COLORS.graph3,
													color: "white",
													border: "none",
													padding: "0.4rem 0.6rem",
													borderRadius: "6px",
													fontWeight: 600,
													fontSize: "0.7rem",
													cursor: submittingIds.tr[tr.id] ? "not-allowed" : "pointer",
													transition: "all 0.2s ease",
													display: "flex",
													alignItems: "center",
													gap: "0.3rem",
													opacity: submittingIds.tr[tr.id] ? 0.6 : 1,
													whiteSpace: "nowrap",
													flexShrink: 0,
												}}
												onMouseEnter={(e) => {
													if (!submittingIds.tr[tr.id]) {
														e.currentTarget.style.background = "#059669";
														e.currentTarget.style.transform = "translateY(-1px)";
													}
												}}
												onMouseLeave={(e) => {
													if (!submittingIds.tr[tr.id]) {
														e.currentTarget.style.background = COLORS.graph3;
														e.currentTarget.style.transform = "translateY(0)";
													}
												}}
											>
												<CheckCircle size={12} />
												{submittingIds.tr[tr.id] ? "Finalizing..." : "Finalize"}
											</button>
										</div>
									</div>
								))}
							</div>
						)}
					</div>
				</div>
			</div>
			<ConfirmationModal
				isOpen={confirmationModal.isOpen}
				title={confirmationModal.title}
				message={confirmationModal.message}
				onConfirm={confirmationModal.onConfirm}
				onCancel={() => setConfirmationModal(prev => ({ ...prev, isOpen: false }))}
				type={confirmationModal.type}
			/>
		</div>
	);
}
