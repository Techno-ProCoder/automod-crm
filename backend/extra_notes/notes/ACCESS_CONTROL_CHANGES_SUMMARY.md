# Access Control Changes Summary
**Date:** November 12, 2025
**Changes Made:** SKU Creation and PO Approval Access Control

---

## Overview
Based on the access control table requirements, the following changes have been implemented to restrict SKU creation to Tier 1 & 2 and PO approval to Tier 1 only across both backend and frontend.

---

## Backend Changes

### 1. Server Routes (`car_crm_backend/server.js`)

#### Removed Tier 3 Access
- ❌ Removed `/api/tier3/skus` route
- ❌ Removed `/api/tier3/purchase-orders` route  
- ❌ Removed `/api/tier3/stock-transfers` route

#### Tier 3 Allowed Routes (Read-Only)
- ✅ `/api/tier3/stock` - View only
- ✅ `/api/tier3/vendors` - View only

**Reason:** Tier 3 should not be able to create SKUs, approve POs, or transfer stock. These endpoints are no longer accessible via the routing layer.

---

### 2. SKU Controller (`car_crm_backend/controllers/tier1/skusController.js`)

#### Added Tier Level Checks

**`createSKU()` function - UNCHANGED**
```javascript
if (tierLevel > 2) {
  return res.status(403).json({
    success: false,
    message: "Only Tier 1 and Tier 2 users can create SKUs"
  });
}
```
- Only Tier 1 (1) and Tier 2 (2) can create SKUs
- Tier 3+ are blocked

**`updateSKU()` function - NEW CHECK ADDED**
```javascript
if (tierLevel > 2) {
  return res.status(403).json({
    success: false,
    message: "Only Tier 1 and Tier 2 users can update SKUs"
  });
}
```

**`deleteSKU()` function - NEW CHECK ADDED**
```javascript
if (tierLevel > 2) {
  return res.status(403).json({
    success: false,
    message: "Only Tier 1 and Tier 2 users can delete SKUs"
  });
}
```

---

### 3. Purchase Orders Controller (`car_crm_backend/controllers/tier1/purchaseOrdersController.js`)

#### Updated Comments & Verified Tier Checks

**`approvePurchaseOrder()` function**
- Comment updated from "Tier 1 or 2 only" → "Tier 1 only"
- Verification: Code already enforces `tierLevel !== 1` check ✓
- Only Tier 1 can approve purchase orders
- Tier 2+ are blocked

**`rejectPurchaseOrder()` function**
- Already verified: Only Tier 1 can reject POs
- `tierLevel !== 1` check is in place ✓

---

### 4. Purchase Orders Routes (`car_crm_backend/routes/tier1/purchaseOrders.js`)

#### Updated Route Comments
- `/api/tier1/purchase-orders/:id/approve` - Updated comment to "Tier 1 only"
- `/api/tier1/purchase-orders/:id/reject` - Updated comment to "Tier 1 only"

---

## Frontend Changes

### 1. Tier 1 Inventory UI (`car_crm/src/pages/tier1/Inventory.jsx`)

**Status:** ✅ FULL ACCESS MAINTAINED
- Added code comment: `// ========== Tier 1 has FULL access: Create/Edit/Delete SKUs, Approve POs, Approve Transfers ==========`
- All SKU management buttons visible
- All PO approval buttons visible
- All transfer approval buttons visible

**Features:**
- ✅ Add/Edit/Delete SKUs
- ✅ Approve Purchase Orders
- ✅ Approve Stock Transfers
- ✅ View and manage inventory

---

### 2. Tier 2 Inventory UI (`car_crm/src/pages/tier2/Inventory.jsx`)

**Status:** ✅ SKU MANAGEMENT ONLY (No PO approval)
- Added code comment: `// ========== Tier 2: Can Create/Edit/Delete SKUs but CANNOT Approve POs ==========`
- Maintains SKU/inventory management capabilities
- Uses standard `/api/tier2/inventory` endpoints

**Features:**
- ✅ Add/Edit/Delete Inventory Items
- ✅ Search and filter inventory
- ✅ Low stock alerts
- ❌ Cannot approve purchase orders (backend will reject)
- ❌ Cannot approve transfers (backend will reject)

---

### 3. Tier 3 Inventory UI (`car_crm/src/pages/tier3/Inventory.jsx`)

**Status:** ✅ READ-ONLY ACCESS ONLY
- Changed title from "Store Inventory" → "Store Inventory (View Only)"
- Added code comment: `// ========== Tier 3: READ-ONLY access, NO SKU creation, NO PO approval, NO transfers ==========`
- Removed "Add Item" button
- Removed "Edit" and "Delete" action buttons from inventory cards

**Features:**
- ✅ View inventory items by location
- ✅ Search and filter inventory
- ✅ View stock status
- ❌ Cannot create SKUs
- ❌ Cannot edit inventory items
- ❌ Cannot delete inventory items
- ❌ Cannot approve POs
- ❌ Cannot approve transfers

---

### 4. Tier 4 & Tier 5 Inventory

**Status:** ✅ NO CHANGES NEEDED
- Tier 4 does not have inventory access
- Tier 5 does not have inventory access
- No inventory pages exist for these tiers

---

## Access Control Matrix

| Feature | Tier 1 | Tier 2 | Tier 3 | Tier 4 | Tier 5 |
|---------|--------|--------|--------|--------|--------|
| **Create SKUs** | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Edit SKUs** | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Delete SKUs** | ✅ | ✅ | ❌ | ❌ | ❌ |
| **View Stock** | ✅ | ✅ | ✅* | ❌ | ❌ |
| **Create POs** | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Approve POs** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **View POs** | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Create Transfers** | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Approve Transfers** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Accept Transfers** | ✅ | ✅ | ❌ | ❌ | ❌ |

*Tier 3: Location-restricted view only

---

## Implementation Details

### Double-Layer Security
1. **Frontend Layer:** UI buttons are hidden/disabled based on tier
2. **Backend Layer:** API endpoints enforce tier level checks
3. **Routing Layer:** Tier 3+ cannot even access `/api/tier3/skus`, `/api/tier3/purchase-orders`, etc.

### Modified Files

**Backend:**
- `car_crm_backend/server.js`
- `car_crm_backend/controllers/tier1/skusController.js`
- `car_crm_backend/controllers/tier1/purchaseOrdersController.js`
- `car_crm_backend/routes/tier1/purchaseOrders.js`

**Frontend:**
- `car_crm/src/pages/tier1/Inventory.jsx`
- `car_crm/src/pages/tier2/Inventory.jsx`
- `car_crm/src/pages/tier3/Inventory.jsx`

---

## Testing Recommendations

1. **Tier 1 Users:**
   - Verify can create, edit, delete SKUs
   - Verify can approve/reject purchase orders
   - Verify can approve/reject stock transfers

2. **Tier 2 Users:**
   - Verify can create, edit, delete SKUs
   - Verify CANNOT approve purchase orders (error: "Only Tier 1 can approve")
   - Verify CANNOT approve transfers (error: "Only Tier 1 can approve")
   - Verify can view inventory
   - Verify "Add Item" button is visible and works

3. **Tier 3 Users:**
   - Verify CANNOT see "Add Item" button
   - Verify CANNOT see Edit/Delete action buttons
   - Verify CAN see inventory in read-only mode
   - Verify title shows "(View Only)"
   - Verify CANNOT access `/api/tier3/skus`, `/api/tier3/purchase-orders` endpoints
   - Verify CAN access `/api/tier3/stock` (read-only)

4. **API Testing:**
   - POST `/api/tier3/skus` → Should return 404 (route not found)
   - POST `/api/tier2/purchase-orders/xyz/approve` → Should return 403 (Tier 1 only)
   - POST `/api/tier1/purchase-orders/xyz/approve` → Should succeed (Tier 1 allowed)

---

## Notes

- All changes maintain backward compatibility with existing tier 1 functionality
- Tier 2 can still view and manage inventory items but cannot approve transactions
- Tier 3 has purely read-only access with location-based filtering
- Backend API layer provides security regardless of frontend implementation
- Comments in code document the access control rationale for future developers

---

## Future Enhancements

- Consider implementing role-based permission system in the permission middleware
- Add audit logs for SKU creation and PO approvals
- Implement approval workflow notifications for Tier 1 users
- Add inventory dashboard for Tier 2 showing pending approvals
