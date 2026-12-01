# Inventory Management System - Complete Workflow

## Overview
A comprehensive inventory management system with SKU management, location-wise stock tracking, monthly inventory updates, purchase order management, and stock transfers.

## Database Tables Used

### Core Tables
- **`skus`**: Master data for all products/items (SKU code, name, category, cost, reorder point)
- **`stock`**: Location-wise stock levels (on_hand, reserved quantities)
- **`stock_txns`**: Transaction log for all stock movements
- **`vendors`**: Vendor/supplier information
- **`purchase_orders`**: PO header records
- **`po_items`**: Line items for each PO
- **`goods_receipts`**: Records of goods received from POs
- **`stock_transfers`**: Inter-location stock transfer requests
- **`locations`**: Company locations/branches

## Workflow Details

### 1. SKU Management (Master Data)
**Purpose**: Maintain master data for all inventory items

**Process**:
1. Tier 1/2/3 can create new SKUs with:
   - Unique SKU code
   - Name, category, brand
   - Cost
   - Reorder point (minimum stock level)
2. SKUs are company-wide (not location-specific)
3. Once created, SKUs appear in all inventory forms
4. SKUs cannot be deleted if stock records exist

**Backend Routes**:
- `GET /api/tier1/skus` - List all SKUs
- `POST /api/tier1/skus` - Create new SKU
- `PATCH /api/tier1/skus/:id` - Update SKU
- `DELETE /api/tier1/skus/:id` - Delete SKU

---

### 2. Initial Inventory Setup
**Purpose**: First-time inventory data entry for a location

**Process**:
1. Admin selects a location
2. Opens "Monthly Update" form
3. All SKUs are displayed with current stock = 0
4. Admin enters actual counted quantities
5. On submit:
   - Creates entries in `stock` table for each SKU at that location
   - Logs initial transactions in `stock_txns`

**Backend Route**:
- `POST /api/tier1/stock/bulk-update`

---

### 3. Monthly Inventory Updates
**Purpose**: Regular physical inventory counts and reconciliation

**Process**:
1. Admin selects location
2. Opens "Monthly Update" form
3. System **pre-fills** current stock levels from database
4. Admin enters new counted quantities
5. Form shows differences (variance)
6. On submit:
   - Updates `stock.on_hand` for each SKU
   - Creates adjustment transactions in `stock_txns`
   - Updates `last_counted_at` timestamp

**Key Feature**: **Pre-filling ensures continuity** - new SKUs added since last update automatically appear in the form

**Backend Route**:
- `POST /api/tier1/stock/bulk-update`

---

### 4. Purchase Order Workflow

#### 4.1 PO Creation (Tier 1, 2, or 3)
**Process**:
1. User creates PO by selecting:
   - Vendor
   - Expected delivery date
   - List of SKUs and quantities
   - Unit costs
2. System calculates subtotal, tax, total
3. PO saved with status = 'draft'

**Backend Route**:
- `POST /api/tier1/purchase-orders`

#### 4.2 PO Submission (Any Tier)
**Process**:
1. User submits draft PO for approval
2. Status changes to 'pending'

**Backend Route**:
- `POST /api/tier1/purchase-orders/:id/submit`

#### 4.3 PO Approval (Tier 1 or 2 ONLY)
**Process**:
1. Tier 1 or 2 reviews pending PO
2. Can approve or reject
3. If approved, status changes to 'approved'

**Backend Routes**:
- `POST /api/tier1/purchase-orders/:id/approve`
- `POST /api/tier1/purchase-orders/:id/reject`

**Access Control**: Only `tierLevel === 1 || tierLevel === 2` can approve

#### 4.4 Goods Receipt (Tier 1 ONLY)
**Purpose**: Receive goods from approved PO and automatically update stock

**Process**:
1. Tier 1 opens approved PO
2. Enters received quantities (may differ from ordered)
3. Selects receiving location
4. On submit:
   - Creates record in `goods_receipts`
   - For each SKU received:
     - Updates `stock.on_hand` at receiving location
     - Creates transaction in `stock_txns` with reason = 'po_receipt'
   - Updates PO status to 'received'

**Backend Route**:
- `POST /api/tier1/goods-receipts/receive`

**Access Control**: Only `tierLevel === 1` can receive goods

---

### 5. Stock Transfer Workflow

#### 5.1 Transfer Request (Tier 1, 2, or 3)
**Purpose**: Request inventory movement between locations

**Process**:
1. User creates transfer request:
   - From location
   - To location
   - SKU
   - Quantity
   - Notes/reason
2. System validates sufficient stock at source location
3. Transfer created with status = 'requested'

**Backend Route**:
- `POST /api/tier1/stock-transfers`

#### 5.2 Transfer Approval (Tier 1 ONLY)
**Purpose**: Authorize stock to be shipped

**Process**:
1. Tier 1 reviews requested transfer
2. Verifies stock availability
3. Approves or rejects
4. If approved:
   - Status changes to 'approved'
   - `shipped_at` timestamp set
   - **Note**: Stock NOT yet deducted (happens on acceptance)

**Backend Routes**:
- `POST /api/tier1/stock-transfers/:id/approve`
- `POST /api/tier1/stock-transfers/:id/reject`

**Access Control**: Only `tierLevel === 1` can approve

#### 5.3 Transfer Acceptance (Tier 1 ONLY)
**Purpose**: Confirm receipt and update stock levels

**Process**:
1. Tier 1 at receiving location accepts transfer
2. Can optionally enter actual received quantity
3. On accept:
   - **Subtracts** quantity from source location's `stock.on_hand`
   - **Adds** quantity to destination location's `stock.on_hand`
   - Creates two transactions in `stock_txns`:
     - One for source location (negative qty, reason = 'transfer_out')
     - One for destination location (positive qty, reason = 'transfer_in')
   - Updates transfer status to 'completed'
   - Sets `received_at` timestamp

**Backend Route**:
- `POST /api/tier1/stock-transfers/:id/accept`

**Access Control**: Only `tierLevel === 1` can accept transfers

---

## Tier-Based Access Control

### Tier 1 (Admin)
- Full access to all features
- Can create/manage SKUs, vendors
- Can create, approve, and receive POs
- Can create, approve, and accept stock transfers
- Can perform monthly inventory updates

### Tier 2 (Area Manager)
- Full access to all features
- Can approve POs (but cannot receive goods)
- Cannot approve or accept stock transfers
- Can perform monthly inventory updates

### Tier 3 (Store Reps)
- Can create SKUs and vendors
- Can create PO requests (requires Tier 1/2 approval)
- Can create transfer requests (requires Tier 1 approval)
- Can perform monthly inventory updates for their location
- **Location-restricted**: Only see data for assigned locations

### Tier 4 & 5
- No inventory management access (can be added if needed)

---

## Key Features

### 1. Pre-filling Logic
- **Monthly updates**: Always pre-filled with current stock levels
- **New SKUs**: Automatically included in subsequent update forms
- Ensures data continuity and easy reconciliation

### 2. Stock Transaction Logging
- Every stock movement is logged in `stock_txns`
- Tracks: quantity, reason, reference IDs, metadata
- Enables complete audit trail
- Reasons include:
  - `manual_adjustment`
  - `monthly_inventory_update`
  - `monthly_inventory_initial`
  - `po_receipt`
  - `transfer_out`
  - `transfer_in`

### 3. Low Stock Alerts
- Automatic alerts when `on_hand <= reorder_point`
- Displayed on dashboard
- Location-specific or company-wide view

### 4. Automatic Stock Updates
- PO receipt automatically adds to stock
- Transfer acceptance automatically moves stock
- No manual stock entry needed for these operations

---

## API Endpoints Summary

### SKUs
```
GET    /api/tier1/skus
POST   /api/tier1/skus
GET    /api/tier1/skus/:id
PATCH  /api/tier1/skus/:id
DELETE /api/tier1/skus/:id
GET    /api/tier1/skus/categories
```

### Stock
```
GET    /api/tier1/stock
GET    /api/tier1/stock/low-stock
GET    /api/tier1/stock/history
GET    /api/tier1/stock/location/:locationId
POST   /api/tier1/stock/initialize
POST   /api/tier1/stock/bulk-update
PATCH  /api/tier1/stock/:stock_id
```

### Vendors
```
GET    /api/tier1/vendors
POST   /api/tier1/vendors
GET    /api/tier1/vendors/:id
PATCH  /api/tier1/vendors/:id
DELETE /api/tier1/vendors/:id
```

### Purchase Orders
```
GET    /api/tier1/purchase-orders
POST   /api/tier1/purchase-orders
GET    /api/tier1/purchase-orders/:id
PATCH  /api/tier1/purchase-orders/:id
DELETE /api/tier1/purchase-orders/:id
POST   /api/tier1/purchase-orders/:id/submit
POST   /api/tier1/purchase-orders/:id/approve  (Tier 1/2 only)
POST   /api/tier1/purchase-orders/:id/reject   (Tier 1/2 only)
```

### Goods Receipts
```
GET    /api/tier1/goods-receipts
GET    /api/tier1/goods-receipts/:id
POST   /api/tier1/goods-receipts/receive  (Tier 1 only)
```

### Stock Transfers
```
GET    /api/tier1/stock-transfers
POST   /api/tier1/stock-transfers
GET    /api/tier1/stock-transfers/:id
POST   /api/tier1/stock-transfers/:id/approve  (Tier 1 only)
POST   /api/tier1/stock-transfers/:id/accept   (Tier 1 only)
POST   /api/tier1/stock-transfers/:id/reject   (Tier 1 only)
POST   /api/tier1/stock-transfers/:id/cancel
```

---

## Frontend Pages

### Main Inventory Page (`InventoryNew.jsx`)
Tabbed interface with:
1. **SKUs Tab**: Manage master SKU data
2. **Stock Levels Tab**: View stock by location, monthly updates
3. **Purchase Orders Tab**: Create and manage POs
4. **Stock Transfers Tab**: Request and manage transfers

### Modals
- Add/Edit SKU modal
- Monthly inventory update form (large modal with all SKUs)
- Create PO modal
- Create transfer modal
- Receive goods modal (PO acceptance)

---

## Implementation Status

### ✅ Completed
- SKU management backend (Tier 1)
- Stock management backend (Tier 1)
- Vendor management backend (Tier 1)
- Purchase order backend with approval workflow (Tier 1)
- Goods receipt backend with auto stock update (Tier 1)
- Stock transfer backend with approval workflow (Tier 1)
- Main inventory frontend with tabs (Tier 1)
- Monthly inventory update form with pre-filling
- All routes registered in server.js
- Tier 2 and Tier 3 route access configured

### 🔄 Pending (Optional Enhancements)
- Vendor management frontend page
- Detailed PO creation form with multiple items
- Goods receipt detailed form
- Stock transfer detailed form with validation
- Stock history/transaction log viewer
- Reporting and analytics
- Bulk import/export functionality
- Barcode scanning integration

---

## Usage Instructions

### Initial Setup
1. Create SKUs for all your products
2. Add vendor information
3. Perform initial inventory count using "Monthly Update"

### Regular Operations
1. **Monthly**: Conduct physical inventory and update using pre-filled form
2. **As Needed**: Create POs when stock is low
3. **As Needed**: Request stock transfers between locations
4. **Monitor**: Check low stock alerts regularly

### Approval Workflows
- Tier 1 handles all approvals and final stock updates
- Tier 2 can approve POs but not receive goods
- Tier 3 creates requests that require approval

---

## Notes
- All stock movements are logged for audit purposes
- System prevents negative stock
- Reorder points trigger low stock alerts
- Stock transfers require approval before stock is moved
- PO receipts automatically update stock levels
- Monthly updates create audit trail of variances

