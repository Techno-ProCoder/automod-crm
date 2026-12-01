import React from "react";
import ReactDOM from "react-dom";
import {
  FiPlus, FiPackage, FiX, FiChevronDown, FiDownload, FiFile, FiUpload
} from "react-icons/fi";
import { skuModalStyles as styles } from "./inventorySkuModalStyles";
import BulkSkuRowsTable from "./BulkSkuRowsTable";
import { UNITS_OF_PROCUREMENT, PER_UNIT_UOMS, getPerUnitMeasurementType, inferPerUnitMeasurementType, applyPerUnitUomChange } from "../../utils/skuUom";
import SkuImageUploadField from "./SkuImageUploadField";
import { moneyNumericProps } from "../../utils/numberInput";

export default function SkuFormModal(props) {
  const {
    open,
    setShowSKUModal,
    closeSkuModal,
    editingSKU,
    skuModalMode,
    setSkuModalMode,
    resetSKUForm,
    uploadingSkus,
    bulkSkus,
    handleBulkSKUSubmit,
    handleSKUSubmit,
    addBulkSKU,
    removeBulkSKU,
    updateBulkSKU,
    validCategories,
    allServices,
    servicesDropdownRow,
    setServicesDropdownRow,
    servicesSearchTerm,
    setServicesSearchTerm,
    bulkServicesTriggerRef,
    bulkServicesDropdownRect,
    categoryDropdownRow,
    setCategoryDropdownRow,
    categoryBulkSearchTerm,
    setCategoryBulkSearchTerm,
    bulkCategoryTriggerRef,
    bulkCategoryDropdownRect,
    handleFileUpload,
    downloadSkuUploadTemplate,
    uploadedFileData,
    setUploadedFileData,
    setBulkSkus,
    skuFormData,
    setSKUFormData,
    categoryDropdownOpen,
    setCategoryDropdownOpen,
    categorySearchTerm,
    setCategorySearchTerm,
    taxRates,
    servicesTriggerRef,
    servicesDropdownOpen,
    setServicesDropdownOpen,
    servicesDropdownRect,
    imageFile,
    setImageFile,
    localPreviewUrl,
    setLocalPreviewUrl,
    removeImage,
    setRemoveImage,
    existingImageFileName
  } = props;

  if (!open) return null;

  const perUnitMeasurementType =
    getPerUnitMeasurementType(skuFormData.per_unit_uom) ||
    (!skuFormData.per_unit_uom ? inferPerUnitMeasurementType(skuFormData) : null);

  const bulkSkuTable = (
    <BulkSkuRowsTable
      bulkSkus={bulkSkus}
      styles={styles}
      updateBulkSKU={updateBulkSKU}
      removeBulkSKU={removeBulkSKU}
      validCategories={validCategories}
      allServices={allServices}
      servicesDropdownRow={servicesDropdownRow}
      setServicesDropdownRow={setServicesDropdownRow}
      servicesSearchTerm={servicesSearchTerm}
      setServicesSearchTerm={setServicesSearchTerm}
      bulkServicesTriggerRef={bulkServicesTriggerRef}
      bulkServicesDropdownRect={bulkServicesDropdownRect}
      categoryDropdownRow={categoryDropdownRow}
      setCategoryDropdownRow={setCategoryDropdownRow}
      categoryBulkSearchTerm={categoryBulkSearchTerm}
      setCategoryBulkSearchTerm={setCategoryBulkSearchTerm}
      bulkCategoryTriggerRef={bulkCategoryTriggerRef}
      bulkCategoryDropdownRect={bulkCategoryDropdownRect}
      taxRates={taxRates}
    />
  );

  return (
      
        <div className="sku-form-modal-overlay">
          <div className="sku-form-modal-panel" style={{ display: 'flex', flexDirection: 'column', padding: 0 }}>
            {/* Fixed Header */}
            <div className="sku-form-modal-header crm-modal-header">
              <div className="crm-modal-header-center">
                <FiPackage size={18} />
                <h2>{editingSKU ? "Edit SKU" : "Add New SKU"}</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => closeSkuModal()}
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>

            {/* Tabs Section - Matching Inventory Page Style */}
            {!editingSKU && (
              <div className="sku-form-modal-tabs tier1-tabs-scroll" style={{
                ...styles.tabs,
                padding: '0 16px',
                marginBottom: 0,
                borderBottom: '1px solid #E5E5E5',
                flexShrink: 0
              }}>
                <button
                  type="button"
                  onClick={() => setSkuModalMode("multiple")}
                  style={{
                    ...styles.tab,
                    ...(skuModalMode === "multiple" ? styles.activeTab : {})
                  }}
                >
                  Add SKUs
                </button>
                <button
                  type="button"
                  onClick={() => setSkuModalMode("upload")}
                  style={{
                    ...styles.tab,
                    ...(skuModalMode === "upload" ? styles.activeTab : {})
                  }}
                >
                  Upload File
                </button>
              </div>
            )}

            {/* Scrollable Content Area */}
            <div className="sku-form-modal-body">

              {skuModalMode === "multiple" && !editingSKU ? (
                <form id="bulk-sku-form" onSubmit={handleBulkSKUSubmit} style={styles.form}>
                  <div className="sku-form-bulk-toolbar" style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ ...styles.label, margin: 0 }}>
                      SKUs to Add ({bulkSkus.length})
                    </label>
                    <button
                      type="button"
                      onClick={addBulkSKU}
                      style={{
                        ...styles.addButton,
                        padding: "6px 12px",
                        fontSize: "12px"
                      }}
                    >
                      <FiPlus size={14} style={{ marginRight: "4px" }} />
                      Add Row
                    </button>
                  </div>

                  {bulkSkus.length === 0 ? (
                    <div style={{
                      padding: '40px 20px',
                      textAlign: 'center',
                      color: '#4B4B4B',
                      fontSize: '13px',
                      background: '#F9F9F9',
                      borderRadius: '8px',
                      border: '2px dashed #E5E5E5'
                    }}>
                      <FiPackage size={32} color="#D1D5DB" style={{ marginBottom: '8px' }} />
                      <div>Click "Add Row" to add SKUs</div>
                    </div>
                  ) : (
                    bulkSkuTable
                  )}

                </form>
              ) : skuModalMode === "upload" && !editingSKU ? (
                <form id="bulk-sku-form" onSubmit={handleBulkSKUSubmit} style={styles.form}>
                  <div style={{ marginBottom: '20px' }}>
                    <label style={{ ...styles.label, marginBottom: '8px', display: 'block' }}>
                      Upload CSV or Excel File
                    </label>
                    <div style={{ marginBottom: '10px', display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={downloadSkuUploadTemplate}
                        style={{ ...styles.secondaryButton, padding: '6px 10px', fontSize: '12px' }}
                      >
                        <FiDownload size={12} style={{ marginRight: '4px' }} />
                        Download Template
                      </button>
                    </div>
                    <div style={{
                      border: '2px dashed #E5E5E5',
                      borderRadius: '8px',
                      padding: '20px',
                      textAlign: 'center',
                      background: '#F9F9F9',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer'
                    }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.currentTarget.style.borderColor = '#FF7A00';
                        e.currentTarget.style.background = '#FFF5EB';
                      }}
                      onDragLeave={(e) => {
                        e.currentTarget.style.borderColor = '#E5E5E5';
                        e.currentTarget.style.background = '#F9F9F9';
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.currentTarget.style.borderColor = '#E5E5E5';
                        e.currentTarget.style.background = '#F9F9F9';
                        const file = e.dataTransfer.files[0];
                        if (file) {
                          const fakeEvent = { target: { files: [file] } };
                          handleFileUpload(fakeEvent);
                        }
                      }}
                    >
                      <input
                        type="file"
                        accept=".csv,.xlsx,.xls"
                        onChange={handleFileUpload}
                        style={{ display: 'none' }}
                        id="file-upload"
                      />
                      <label htmlFor="file-upload" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                        <FiUpload size={32} color="#FF7A00" />
                        <div style={{ fontSize: '13px', color: '#1A1A1A', fontWeight: 600 }}>
                          Click to upload or drag and drop
                        </div>
                        <div style={{ fontSize: '11px', color: '#4B4B4B' }}>
                          CSV or Excel files (.csv, .xlsx, .xls)
                        </div>
                        <div style={{ fontSize: '10px', color: '#4B4B4B', marginTop: '8px', padding: '8px', background: '#FFFFFF', borderRadius: '4px', textAlign: 'left', width: '100%' }}>
                          <strong>Required columns:</strong> Code, Name, Category<br />
                          <strong>Optional columns:</strong> Brand, Description, Unit of Procurement, Volume/Weight/Length Per Unit, Per Unit UoM, Service IDs, Cost, Reorder Point, Min Quantity Ordered, Is Priority Item, Consumption, Tax Type ID, Tax Rate
                        </div>
                      </label>
                    </div>
                    {uploadedFileData && (
                      <div style={{
                        marginTop: '12px',
                        padding: '12px',
                        background: '#DCFCE7',
                        borderRadius: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '13px',
                        color: '#166534'
                      }}>
                        <FiFile size={16} />
                        <span><strong>{uploadedFileData.fileName}</strong> - {uploadedFileData.count} SKU(s) loaded</span>
                        <button
                          type="button"
                          onClick={() => {
                            setUploadedFileData(null);
                            setBulkSkus([]);
                          }}
                          style={{
                            marginLeft: 'auto',
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            color: '#166534'
                          }}
                        >
                          <FiX size={16} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="sku-form-bulk-toolbar" style={{ marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ ...styles.label, margin: 0 }}>
                      SKUs to Add ({bulkSkus.length})
                    </label>
                    <button
                      type="button"
                      onClick={addBulkSKU}
                      style={{
                        ...styles.secondaryButton,
                        padding: "6px 12px",
                        fontSize: "12px"
                      }}
                    >
                      <FiPlus size={12} style={{ marginRight: "4px" }} />
                      Add Row
                    </button>
                  </div>

                  {bulkSkus.length === 0 ? (
                    <div style={{
                      padding: '40px 20px',
                      textAlign: 'center',
                      color: '#4B4B4B',
                      fontSize: '13px',
                      background: '#F9F9F9',
                      borderRadius: '8px',
                      border: '2px dashed #E5E5E5'
                    }}>
                      <FiPackage size={32} color="#D1D5DB" style={{ marginBottom: '8px' }} />
                      <div>No SKUs added. Upload a file or click "Add Row" to add manually.</div>
                    </div>
                  ) : (
                    bulkSkuTable
                  )}

                </form>
              ) : editingSKU ? (
                <form id="edit-sku-form" onSubmit={handleSKUSubmit} style={styles.form}>
                  <SkuImageUploadField
                    skuId={editingSKU?.id}
                    existingImageFileName={existingImageFileName}
                    imageFile={imageFile}
                    setImageFile={setImageFile}
                    localPreviewUrl={localPreviewUrl}
                    setLocalPreviewUrl={setLocalPreviewUrl}
                    removeImage={removeImage}
                    setRemoveImage={setRemoveImage}
                  />
                  <div className="sku-form-single-grid" style={styles.formGrid}>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>SKU Code</label>
                      <input
                        type="text"
                        value={skuFormData.code}
                        onChange={(e) => setSKUFormData({ ...skuFormData, code: e.target.value })}
                        placeholder="Auto (e.g. SKU-CH-100) or enter custom code"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Name *</label>
                      <input
                        type="text"
                        required
                        value={skuFormData.name}
                        onChange={(e) => setSKUFormData({ ...skuFormData, name: e.target.value })}
                        placeholder="Enter product name"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Category *</label>
                      <div style={{ position: 'relative' }}>
                        <input
                          type="text"
                          required
                          value={skuFormData.category}
                          onChange={(e) => {
                            setSKUFormData({ ...skuFormData, category: e.target.value });
                            setCategorySearchTerm(e.target.value);
                            setCategoryDropdownOpen(true);
                          }}
                          onFocus={() => {
                            setCategoryDropdownOpen(true);
                            setCategorySearchTerm(skuFormData.category);
                          }}
                          onBlur={() => {
                            setTimeout(() => setCategoryDropdownOpen(false), 200);
                          }}
                          placeholder="Type or select a category"
                          style={styles.input}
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
                            {validCategories
                              .filter(cat => !categorySearchTerm || cat.toLowerCase().includes(categorySearchTerm.toLowerCase()))
                              .map((cat, idx) => (
                                <div
                                  key={idx}
                                  onClick={() => {
                                    setSKUFormData({ ...skuFormData, category: cat });
                                    setCategorySearchTerm(cat);
                                    setCategoryDropdownOpen(false);
                                  }}
                                  style={{
                                    padding: '10px 12px',
                                    cursor: 'pointer',
                                    borderBottom: '1px solid #f3f4f6',
                                    fontSize: '13px',
                                    color: '#1A1A1A',
                                    textTransform: 'capitalize'
                                  }}
                                  onMouseEnter={(e) => e.target.style.background = '#f9f9f9'}
                                  onMouseLeave={(e) => e.target.style.background = '#fff'}
                                >
                                  {cat}
                                </div>
                              ))}
                            {categorySearchTerm && !validCategories.some(cat => cat.toLowerCase() === categorySearchTerm.toLowerCase()) && (
                              <div
                                onClick={() => {
                                  setSKUFormData({ ...skuFormData, category: categorySearchTerm });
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
                            {!categorySearchTerm && validCategories.length === 0 && (
                              <div style={{
                                padding: '10px 12px',
                                fontSize: '13px',
                                color: '#999',
                                textAlign: 'center'
                              }}>
                                Type to create a new category
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Brand</label>
                      <input
                        type="text"
                        value={skuFormData.brand}
                        onChange={(e) => setSKUFormData({ ...skuFormData, brand: e.target.value })}
                        placeholder="Enter brand name (optional)"
                        style={styles.input}
                      />
                    </div>
                    <div style={{ ...styles.inputGroup, gridColumn: "1 / -1" }}>
                      <label style={styles.label}>Description</label>
                      <textarea
                        value={skuFormData.description || ""}
                        onChange={(e) => setSKUFormData({ ...skuFormData, description: e.target.value })}
                        placeholder="Enter product description (optional)"
                        rows={3}
                        style={{ ...styles.input, resize: "vertical", minHeight: "72px" }}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Cost</label>
                      <input
                        type="number"
                        {...moneyNumericProps}
                        min="0"
                        step="0.01"
                        value={skuFormData.cost || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSKUFormData({ ...skuFormData, cost: val === "" ? 0 : parseFloat(val) || 0 });
                        }}
                        placeholder="0.00"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Reorder Point</label>
                      <input
                        type="number"
                        min="0"
                        value={skuFormData.reorder_point || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSKUFormData({ ...skuFormData, reorder_point: val === "" ? 0 : parseInt(val) || 0 });
                        }}
                        placeholder="0"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Min Qty Order</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={skuFormData.min_quantity_ordered ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSKUFormData({ ...skuFormData, min_quantity_ordered: val === "" ? null : (parseFloat(val) || 0) });
                        }}
                        placeholder="—"
                        title="If any warehouse order line has qty >= this value, Tier 1A approval is required"
                        style={styles.input}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Priority Item</label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={!!skuFormData.is_priority_item}
                          onChange={(e) => setSKUFormData({ ...skuFormData, is_priority_item: e.target.checked })}
                        />
                        <span style={{ fontSize: 13, color: '#4B4B4B' }}>Price/discount changes require Tier 1A approval</span>
                      </label>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Consumption</label>
                      <select
                        value={skuFormData.consumption || "absolute"}
                        onChange={(e) => setSKUFormData({ ...skuFormData, consumption: e.target.value })}
                        style={styles.input}
                      >
                        <option value="absolute">Absolute (deduct from inventory)</option>
                        <option value="partial">Partial (no deduction)</option>
                      </select>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Unit of Procurement</label>
                      <select
                        value={skuFormData.unit_of_procurement || "pieces"}
                        onChange={(e) => setSKUFormData({ ...skuFormData, unit_of_procurement: e.target.value })}
                        style={styles.input}
                      >
                        {UNITS_OF_PROCUREMENT.map((u) => (
                          <option key={u.value} value={u.value}>{u.label}</option>
                        ))}
                      </select>
                    </div>
                    <div style={{ ...styles.inputGroup, gridColumn: "1 / -1" }}>
                      <label style={styles.label}>Per-Unit Measurement (optional defaults for orders)</label>
                      <div className="sku-form-single-grid" style={{ ...styles.formGrid, marginTop: 8 }}>
                        <div style={styles.inputGroup}>
                          <label style={{ ...styles.label, fontSize: 11 }}>Per-Unit UoM</label>
                          <select
                            value={skuFormData.per_unit_uom || ""}
                            onChange={(e) => setSKUFormData(applyPerUnitUomChange(skuFormData, e.target.value))}
                            style={styles.input}
                          >
                            <option value="">— Select —</option>
                            {PER_UNIT_UOMS.map((u) => (
                              <option key={u.value} value={u.value}>{u.label}</option>
                            ))}
                          </select>
                        </div>
                        {perUnitMeasurementType === 'volume' && (
                          <div style={styles.inputGroup}>
                            <label style={{ ...styles.label, fontSize: 11 }}>Volume Per Unit</label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={skuFormData.volume_per_unit ?? ""}
                              onChange={(e) => setSKUFormData({ ...skuFormData, volume_per_unit: e.target.value === "" ? null : parseFloat(e.target.value) || 0 })}
                              placeholder="e.g. 0.5"
                              style={styles.input}
                            />
                          </div>
                        )}
                        {perUnitMeasurementType === 'weight' && (
                          <div style={styles.inputGroup}>
                            <label style={{ ...styles.label, fontSize: 11 }}>Weight Per Unit</label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={skuFormData.weight_per_unit ?? ""}
                              onChange={(e) => setSKUFormData({ ...skuFormData, weight_per_unit: e.target.value === "" ? null : parseFloat(e.target.value) || 0 })}
                              placeholder="e.g. 2.5"
                              style={styles.input}
                            />
                          </div>
                        )}
                        {perUnitMeasurementType === 'length' && (
                          <div style={styles.inputGroup}>
                            <label style={{ ...styles.label, fontSize: 11 }}>Length Per Unit</label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={skuFormData.length_per_unit ?? ""}
                              onChange={(e) => setSKUFormData({ ...skuFormData, length_per_unit: e.target.value === "" ? null : parseFloat(e.target.value) || 0 })}
                              placeholder="e.g. 3"
                              style={styles.input}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>Tax Type (Default)</label>
                      <select
                        value={skuFormData.tax_type_id || ""}
                        onChange={(e) => {
                          const value = e.target.value;
                          const selectedTax = taxRates.find(t => String(t.id) === value);
                          setSKUFormData({
                            ...skuFormData,
                            tax_type_id: value || "",
                            tax_rate: selectedTax ? selectedTax.rate : 0
                          });
                        }}
                        style={styles.input}
                      >
                        <option value="">— No Tax —</option>
                        {taxRates.map(tax => (
                          <option key={tax.id} value={String(tax.id)}>{tax.name} ({tax.rate}%)</option>
                        ))}
                      </select>
                      {skuFormData.tax_type_id && (
                        <div style={{ marginTop: '4px', fontSize: '11px', color: '#FF7A00' }}>
                          Tax rate: {skuFormData.tax_rate}%
                        </div>
                      )}
                    </div>

                    <label style={styles.label}>Services (used in)</label>
                    <div
                      ref={servicesTriggerRef}
                      style={{ position: 'relative' }}
                    >
                      <div
                        role="combobox"
                        aria-expanded={servicesDropdownOpen}
                        aria-haspopup="listbox"
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '6px',
                          alignItems: 'center',
                          minHeight: '36px',
                          padding: '6px 10px 6px 12px',
                          border: '1px solid #E5E5E5',
                          borderRadius: '6px',
                          background: '#fff',
                          cursor: 'text',
                          alignContent: 'center'
                        }}
                      >
                        {(skuFormData.service_ids || []).map(id => {
                          const svc = allServices.find(s => s.id === id);
                          return svc ? (
                            <span
                              key={id}
                              style={{
                                padding: '2px 8px',
                                background: '#FF7A00',
                                color: '#fff',
                                borderRadius: '4px',
                                fontSize: '12px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              {svc.name}
                              <FiX
                                size={12}
                                style={{ cursor: 'pointer' }}
                                onClick={(e) => {
                                  e.stopPropagation(); setSKUFormData({
                                    ...skuFormData,
                                    service_ids: (skuFormData.service_ids || []).filter(x => x !== id)
                                  });
                                }}
                              />
                            </span>
                          ) : null;
                        })}
                        <input
                          type="text"
                          value={servicesDropdownOpen ? servicesSearchTerm : ''}
                          onChange={(e) => {
                            setServicesSearchTerm(e.target.value);
                            setServicesDropdownOpen(true);
                          }}
                          onFocus={() => { setServicesSearchTerm(''); setServicesDropdownOpen(true); }}
                          onBlur={() => setTimeout(() => setServicesDropdownOpen(false), 220)}
                          placeholder="Search and select services..."
                          style={{
                            border: 'none',
                            outline: 'none',
                            flex: 1,
                            minWidth: '120px',
                            fontSize: '13px',
                            background: 'transparent'
                          }}
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          onMouseDown={(e) => { e.preventDefault(); setServicesDropdownOpen(v => !v); if (!servicesDropdownOpen) setServicesSearchTerm(''); }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            cursor: 'pointer',
                            padding: '4px',
                            display: 'flex',
                            alignItems: 'center',
                            color: '#4B4B4B',
                            marginLeft: '4px'
                          }}
                          aria-label="Open services list"
                        >
                          <FiChevronDown size={18} style={{ transform: servicesDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                        </button>
                      </div>
                      {servicesDropdownOpen && servicesDropdownRect && ReactDOM.createPortal(
                        <div
                          role="listbox"
                          style={{
                            position: 'fixed',
                            top: servicesDropdownRect.top,
                            left: servicesDropdownRect.left,
                            width: servicesDropdownRect.width,
                            maxHeight: '220px',
                            overflowY: 'auto',
                            background: '#fff',
                            border: '1px solid #E5E5E5',
                            borderRadius: '6px',
                            boxShadow: '0 6px 16px rgba(0,0,0,0.12)',
                            zIndex: 100000
                          }}
                        >
                          {allServices
                            .filter(s => !(skuFormData.service_ids || []).includes(s.id))
                            .filter(s => !servicesSearchTerm || (s.name || '').toLowerCase().includes(servicesSearchTerm.toLowerCase()))
                            .map(s => (
                              <div
                                key={s.id}
                                role="option"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setSKUFormData({
                                    ...skuFormData,
                                    service_ids: [...(skuFormData.service_ids || []), s.id]
                                  });
                                  setServicesSearchTerm('');
                                }}
                                style={{
                                  padding: '10px 12px',
                                  cursor: 'pointer',
                                  borderBottom: '1px solid #f3f4f6',
                                  fontSize: '13px',
                                  color: '#1A1A1A'
                                }}
                                onMouseEnter={e => { e.currentTarget.style.background = '#f9f9f9'; }}
                                onMouseLeave={e => { e.currentTarget.style.background = '#fff'; }}
                              >
                                {s.name}
                              </div>
                            ))}
                          {allServices.filter(s => !(skuFormData.service_ids || []).includes(s.id)).filter(s => !servicesSearchTerm || (s.name || '').toLowerCase().includes(servicesSearchTerm.toLowerCase())).length === 0 && (
                            <div style={{ padding: '10px 12px', fontSize: '13px', color: '#999' }}>
                              {servicesSearchTerm ? 'No matching services' : 'All services selected'}
                            </div>
                          )}
                        </div>,
                        document.body
                      )}
                    </div>
                  </div>
                </form>
              ) : null}
          </div>

            <div className="crm-modal-footer sku-form-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={() => closeSkuModal()}
              >
                Cancel
              </button>
              {skuModalMode === "multiple" && !editingSKU && (
                <button
                  type="submit"
                  form="bulk-sku-form"
                  className="crm-modal-btn crm-modal-btn-primary"
                  disabled={uploadingSkus || bulkSkus.length === 0}
                >
                  {uploadingSkus ? "Creating..." : `Create ${bulkSkus.length} SKU(s)`}
                </button>
              )}
              {skuModalMode === "upload" && !editingSKU && (
                <button
                  type="submit"
                  form="bulk-sku-form"
                  className="crm-modal-btn crm-modal-btn-primary"
                  disabled={uploadingSkus || bulkSkus.length === 0}
                >
                  {uploadingSkus ? "Creating..." : `Create ${bulkSkus.length} SKU(s)`}
                </button>
              )}
              {editingSKU && (
                <button type="submit" form="edit-sku-form" className="crm-modal-btn crm-modal-btn-primary">
                  Update SKU
                </button>
              )}
            </div>
        </div>
        </div>
  );
}
