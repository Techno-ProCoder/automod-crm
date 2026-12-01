import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { FiPackage, FiAlertCircle } from "react-icons/fi";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import { moneyNumericProps } from "../../utils/numberInput";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function Inventory() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  // ========== Tier 2: Can Create/Edit/Delete SKUs but CANNOT Approve POs ==========
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categorySearchTerm, setCategorySearchTerm] = useState("");

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
  });

  const requestConfirmation = (title, message, onConfirm) => {
    setConfirmationModal({
      isOpen: true,
      title,
      message,
      onConfirm,
    });
  };

  const closeConfirmation = () => {
    setConfirmationModal((prev) => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = async () => {
    if (confirmationModal.onConfirm) {
      await confirmationModal.onConfirm();
    }
    closeConfirmation();
  };

  const [formData, setFormData] = useState({
    item_name: "",
    sku: "",
    category: "",
    current_stock: 0,
    minimum_stock_level: 0,
    unit_price: 0,
    unit_of_measurement: "",
    location_id: "",
    supplier_name: "",
    supplier_contact: "",
    description: ""
  });

  const fetchInventory = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier2/inventory`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setItems(response.data.inventory);
      }
      if (!silent) setLoading(false);
    } catch (err) {
      console.error('Error fetching inventory:', err);
      setError(err.response?.data?.message || 'Failed to fetch inventory');
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInventory(false);
  }, [fetchInventory]);

  const fetchInventoryRef = useRef(fetchInventory);
  fetchInventoryRef.current = fetchInventory;

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchInventoryRef.current(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('accessToken');

      if (editingItem) {
        await axios.patch(
          `${API_URL}/tier2/inventory/${editingItem.id}`,
          formData,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      } else {
        await axios.post(
          `${API_URL}/tier2/inventory`,
          formData,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }

      fetchInventory(false);
      resetForm();
      setShowAddModal(false);
      showSuccess("Success", editingItem ? "Inventory item updated successfully" : "Inventory item added successfully");
    } catch (err) {
      console.error('Error saving inventory:', err);
      showError("Error", err.response?.data?.message || 'Failed to save inventory item');
    }
  };



  const handleEdit = (item) => {
    setEditingItem(item);
    setFormData({
      item_name: item.item_name || "",
      sku: item.sku || "",
      category: item.category || "",
      current_stock: item.current_stock || 0,
      minimum_stock_level: item.minimum_stock_level || 0,
      unit_price: item.unit_price || 0,
      unit_of_measurement: item.unit_of_measurement || "",
      location_id: item.location_id || "",
      supplier_name: item.supplier_name || "",
      supplier_contact: item.supplier_contact || "",
      description: item.description || ""
    });
    setShowAddModal(true);
  };

  const resetForm = () => {
    setFormData({
      item_name: "",
      sku: "",
      category: "",
      current_stock: 0,
      minimum_stock_level: 0,
      unit_price: 0,
      unit_of_measurement: "",
      location_id: "",
      supplier_name: "",
      supplier_contact: "",
      description: ""
    });
    setEditingItem(null);
    setCategorySearchTerm("");
    setCategoryDropdownOpen(false);
  };

  const filteredItems = items.filter(item => {
    const matchesSearch = item.item_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.sku?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = filterCategory === "all" || item.category === filterCategory;
    const matchesLowStock = !showLowStockOnly || (item.current_stock <= item.minimum_stock_level);

    return matchesSearch && matchesCategory && matchesLowStock;
  });

  const lowStockCount = items.filter(item => item.current_stock <= item.minimum_stock_level).length;
  const categories = [...new Set(items.map(item => item.category).filter(Boolean))];

  if (loading) {
    return (
      <CrmSkeleton name="tier2-inventory-page" loading layout="tier2-table-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (error) {
    return (
      <div className="inventory-error">
        <FiAlertCircle size={48} />
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="inventory-container">

      {/* Header */}
      <div className="inventory-header">
        <h1 className="inventory-title">
          Inventory Management
        </h1>
        <div className="inventory-stats">
          <div className="inventory-stat-card warning">
            <span>
              <FiAlertCircle className="inventory-stat-icon" />
              {lowStockCount} Low Stock Items
            </span>
          </div>
          <div className="inventory-stat-card info">
            <span>
              <FiPackage className="inventory-stat-icon" />
              {items.length} Total Items
            </span>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="inventory-controls">
        <input
          type="text"
          placeholder="Search by name or SKU..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="inventory-search"
        />

        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="inventory-filter"
        >
          <option value="all">All Categories</option>
          {categories.map(cat => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>

        <label className="inventory-checkbox-label">
          <input
            type="checkbox"
            checked={showLowStockOnly}
            onChange={(e) => setShowLowStockOnly(e.target.checked)}
          />
          Low Stock Only
        </label>
      </div>

      {/* Inventory Table */}
      <div className={`inventory-table-container crm-inventory-mobile ${TIER1_TABLE_SCROLL}`}>
        <table className="inventory-table crm-inventory-mobile-table">
          <thead>
            <tr>
              <th>SKU</th>
              <th>Item Name</th>
              <th>Category</th>
              <th>Current Stock</th>
              <th>Min Level</th>
              <th>Unit Price</th>
              <th>UoM</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.length === 0 ? (
              <tr>
                <td colSpan="8" className="inventory-empty-state">
                  No inventory items found
                </td>
              </tr>
            ) : (
              filteredItems.map(item => {
                const isLowStock = item.current_stock <= item.minimum_stock_level;
                return (
                  <tr key={item.id}>
                    <td data-label="SKU"><code className="inventory-sku-code">{item.sku}</code></td>
                    <td data-label="Item Name">{item.item_name}</td>
                    <td data-label="Category">{item.category}</td>
                    <td data-label="Current Stock" className={`inventory-stock-value ${isLowStock ? 'low' : 'good'}`}>
                      {item.current_stock}
                    </td>
                    <td data-label="Min Level">{item.minimum_stock_level}</td>
                    <td data-label="Unit Price">{formatMoney(item.unit_price)}</td>
                    <td data-label="UoM">{item.unit_of_measurement || '—'}</td>
                    <td data-label="Status">
                      {isLowStock ? (
                        <span className="inventory-status-badge low-stock">
                          Low Stock
                        </span>
                      ) : (
                        <span className="inventory-status-badge in-stock">
                          In Stock
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Modal */}
      {showAddModal && (
        <div className="inventory-modal-overlay">
          <div className="inventory-modal-content">
            <div className="inventory-modal-header">
              <h2 className="inventory-modal-title">
                {editingItem ? 'Edit Item' : 'Add New Item'}
              </h2>
              <button onClick={() => { setShowAddModal(false); resetForm(); }} className="inventory-modal-close">
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="inventory-form-grid">
                <div className="inventory-form-group">
                  <label className="inventory-form-label">Item Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.item_name}
                    onChange={(e) => setFormData({ ...formData, item_name: e.target.value })}
                    placeholder="Enter item name"
                    className="inventory-form-input"
                  />
                </div>

                <div className="inventory-form-group">
                  <label className="inventory-form-label">SKU *</label>
                  <input
                    type="text"
                    required
                    value={formData.sku}
                    onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                    placeholder="Enter SKU code (e.g., CC100)"
                    className="inventory-form-input"
                  />
                </div>

                <div className="inventory-form-group">
                  <label className="inventory-form-label">Category</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={formData.category}
                      onChange={(e) => {
                        setFormData({ ...formData, category: e.target.value });
                        setCategorySearchTerm(e.target.value);
                        setCategoryDropdownOpen(true);
                      }}
                      onFocus={() => {
                        setCategoryDropdownOpen(true);
                        setCategorySearchTerm(formData.category);
                      }}
                      onBlur={() => {
                        setTimeout(() => setCategoryDropdownOpen(false), 200);
                      }}
                      placeholder="Select or type a new category"
                      className="inventory-form-input"
                    />
                    {categoryDropdownOpen && (
                      <div style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        background: '#fff',
                        border: '1px solid #E5E5E5',
                        borderRadius: '6px',
                        maxHeight: '200px',
                        overflowY: 'auto',
                        zIndex: 1000,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                        marginTop: '4px'
                      }}>
                        {categories
                          .filter(cat => !categorySearchTerm || cat.toLowerCase().includes(categorySearchTerm.toLowerCase()))
                          .map((cat, idx) => (
                            <div
                              key={idx}
                              onClick={() => {
                                setFormData({ ...formData, category: cat });
                                setCategorySearchTerm(cat);
                                setCategoryDropdownOpen(false);
                              }}
                              style={{
                                padding: '10px 12px',
                                cursor: 'pointer',
                                borderBottom: '1px solid #f3f4f6',
                                fontSize: '13px',
                                color: '#1A1A1A'
                              }}
                              onMouseEnter={(e) => e.target.style.background = '#f9f9f9'}
                              onMouseLeave={(e) => e.target.style.background = '#fff'}
                            >
                              {cat}
                            </div>
                          ))}
                        {categorySearchTerm && !categories.some(cat => cat.toLowerCase() === categorySearchTerm.toLowerCase()) && (
                          <div
                            onClick={() => {
                              setFormData({ ...formData, category: categorySearchTerm });
                              setCategoryDropdownOpen(false);
                            }}
                            style={{
                              padding: '10px 12px',
                              cursor: 'pointer',
                              borderTop: '1px solid #E5E5E5',
                              fontSize: '13px',
                              color: '#FF7A00',
                              fontWeight: 600,
                              background: '#FFF5EB'
                            }}
                            onMouseEnter={(e) => e.target.style.background = '#FFE5CC'}
                            onMouseLeave={(e) => e.target.style.background = '#FFF5EB'}
                          >
                            + Create "{categorySearchTerm}"
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="inventory-form-group">
                  <label className="inventory-form-label">Unit of Measurement</label>
                  <input
                    type="text"
                    value={formData.unit_of_measurement}
                    onChange={(e) => setFormData({ ...formData, unit_of_measurement: e.target.value })}
                    className="inventory-form-input"
                    placeholder="pcs, kg, liters, etc."
                  />
                </div>

                <div className="inventory-form-group">
                  <label className="inventory-form-label">Current Stock</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.current_stock}
                    onChange={(e) => setFormData({ ...formData, current_stock: e.target.value })}
                    placeholder="0"
                    className="inventory-form-input"
                  />
                </div>

                <div className="inventory-form-group">
                  <label className="inventory-form-label">Minimum Stock Level</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.minimum_stock_level}
                    onChange={(e) => setFormData({ ...formData, minimum_stock_level: e.target.value })}
                    placeholder="0"
                    className="inventory-form-input"
                  />
                </div>

                <div className="inventory-form-group">
                  <label className="inventory-form-label">Unit Price</label>
                  <input
                    type="number"
                    {...moneyNumericProps}
                    min="0"
                    step="0.01"
                    value={formData.unit_price}
                    onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })}
                    placeholder="0.00"
                    className="inventory-form-input"
                  />
                </div>

                <div className="inventory-form-group">
                  <label className="inventory-form-label">Supplier Name</label>
                  <input
                    type="text"
                    value={formData.supplier_name}
                    onChange={(e) => setFormData({ ...formData, supplier_name: e.target.value })}
                    placeholder="Enter supplier name (optional)"
                    className="inventory-form-input"
                  />
                </div>

                <div className="inventory-form-group full-width">
                  <label className="inventory-form-label">Description</label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Enter item description (optional)"
                    className="inventory-form-textarea"
                  />
                </div>
              </div>

              <div className="inventory-form-actions">
                <button
                  type="button"
                  onClick={() => { setShowAddModal(false); resetForm(); }}
                  className="inventory-form-cancel"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inventory-form-submit"
                >
                  {editingItem ? 'Update' : 'Add'} Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={handleConfirmationAction}
        onCancel={closeConfirmation}
      />
    </div>
  );
}

