const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne, remove, upsert } = require("../../utils/pg");

const LOCATION_LIST_SELECT = `
  l.*,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', b.id, 'name', b.name, 'bay_number', b.bay_number, 'is_active', b.is_active
    ) ORDER BY b.bay_number NULLS LAST, b.name)
     FROM bays b WHERE b.location_id = l.id),
    '[]'::json
  ) AS bays,
  CASE WHEN so.id IS NOT NULL THEN
    json_build_object('id', so.id, 'first_name', so.first_name, 'last_name', so.last_name, 'email', so.email, 'mobile', so.mobile, 'role', so.role)
  END AS store_owner,
  CASE WHEN fo.id IS NOT NULL THEN
    json_build_object('id', fo.id, 'first_name', fo.first_name, 'last_name', fo.last_name, 'email', fo.email, 'mobile', fo.mobile, 'role', fo.role)
  END AS franchise_owner`;

const LOCATION_DETAIL_SELECT = `
  l.*,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', b.id, 'name', b.name, 'bay_number', b.bay_number, 'bay_capacity', b.bay_capacity, 'is_active', b.is_active
    ) ORDER BY b.bay_number NULLS LAST, b.name)
     FROM bays b WHERE b.location_id = l.id),
    '[]'::json
  ) AS bays,
  CASE WHEN so.id IS NOT NULL THEN
    json_build_object('id', so.id, 'first_name', so.first_name, 'last_name', so.last_name, 'email', so.email, 'mobile', so.mobile, 'role', so.role)
  END AS store_owner,
  CASE WHEN fo.id IS NOT NULL THEN
    json_build_object('id', fo.id, 'first_name', fo.first_name, 'last_name', fo.last_name, 'email', fo.email, 'mobile', fo.mobile, 'role', fo.role)
  END AS franchise_owner`;

const WAREHOUSE_LIST_SELECT = `
  l.*,
  CASE WHEN so.id IS NOT NULL THEN
    json_build_object('id', so.id, 'first_name', so.first_name, 'last_name', so.last_name, 'mobile', so.mobile, 'email', so.email)
  END AS store_owner,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', b.id, 'name', b.name, 'is_active', b.is_active
    ) ORDER BY b.name)
     FROM bays b WHERE b.location_id = l.id),
    '[]'::json
  ) AS bays`;

const LOCATION_FROM_JOINS = `
  FROM locations l
  LEFT JOIN staff so ON so.id = l.store_owner_id
  LEFT JOIN staff fo ON fo.id = l.franchise_owner_id`;

// @desc    Get all locations for the user's company
// @route   GET /tier1/locations
// @access  Tier 1+ (company-specific)
exports.getLocations = async (req, res) => {
  try {
    const { companyId } = req.user;

    const parts = ['l.company_id = $1'];
    const params = [companyId];

    // Franchise scoping: franchise staff only see their franchise location
    const forReportsFilter = ['1', 'true', 'yes'].includes(
      String(req.query.reports_location_filter || '').toLowerCase()
    );
    const excludeWarehouse = ['1', 'true', 'yes'].includes(
      String(req.query.exclude_warehouse || '').toLowerCase()
    );
    const canListAllCompanyLocations =
      forReportsFilter && [1, 2, 11].includes(req.user.tierLevel);
    if (req.user.isScopedToLocation && req.user.locationId && !canListAllCompanyLocations) {
      params.push(req.user.locationId);
      parts.push(`l.id = $${params.length}`);
    }
    if (excludeWarehouse) {
      parts.push('l.is_warehouse = false');
    }

    const { data, error } = await query(
      `SELECT ${LOCATION_LIST_SELECT}
       ${LOCATION_FROM_JOINS}
       WHERE ${parts.join(' AND ')}
       ORDER BY l.name ASC`,
      params
    );

    if (error) throw error;

    res.json({
      success: true,
      locations: data || [],
      count: data?.length || 0
    });
  } catch (error) {
    console.error('Error fetching locations:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch locations',
      error: error.message
    });
  }
};

// @desc    Get single location by ID
// @route   GET /tier1/locations/:id
// @access  Tier 1+ (company-specific)
exports.getLocationById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    // Franchise scoping: prevent franchise staff from accessing other locations
    if (req.user.isScopedToLocation && req.user.locationId && id !== req.user.locationId) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You can only view your franchise location.'
      });
    }

    const { data, error } = await queryOne(
      `SELECT ${LOCATION_DETAIL_SELECT}
       ${LOCATION_FROM_JOINS}
       WHERE l.id = $1 AND l.company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: 'Location not found'
      });
    }

    res.json({
      success: true,
      data
    });
  } catch (error) {
    console.error('Error fetching location:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch location',
      error: error.message
    });
  }
};

// @desc    Create new location (franchise staff cannot create new locations)
// @route   POST /tier1/locations
// @access  Tier 1 only
exports.createLocation = async (req, res) => {
  try {
    // Franchise staff cannot create new locations
    if (req.user.isScopedToLocation) {
      return res.status(403).json({
        success: false,
        message: 'Franchise staff cannot create new locations.'
      });
    }

    const { companyId, id: userId } = req.user;
    const {
      name,
      branch_code,
      address_json,
      is_active,
      is_warehouse,
      store_owner_id,
      store_owner_email,
      is_franchise,
      franchise_owner_id,
      franchise_name
    } = req.body;

    const normalizedBranchCode = branch_code?.toString().trim().toUpperCase() || null;

    // Validation
    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Location name is required'
      });
    }

    if (!is_warehouse && !normalizedBranchCode) {
      return res.status(400).json({
        success: false,
        message: 'Location code is required for service locations'
      });
    }

    if (normalizedBranchCode) {
      const { data: existingCode } = await queryMaybeOne(
        `SELECT id FROM locations WHERE company_id = $1 AND branch_code = $2`,
        [companyId, normalizedBranchCode]
      );

      if (existingCode) {
        return res.status(400).json({
          success: false,
          message: 'Location code already exists for this company'
        });
      }
    }

    // If a store owner is selected, ensure they have a staff record
    // (Tier 6 users created via superadmin may only exist in the users table)
    let finalStoreOwnerId = store_owner_id || null;
    if (finalStoreOwnerId) {
      const { data: existingStaff } = await queryOne(
        `SELECT id FROM staff WHERE id = $1`,
        [finalStoreOwnerId]
      );

      if (!existingStaff) {
        // Staff record doesn't exist — check users table and create one
        const { data: userData } = await queryOne(
          `SELECT id, name, email, tier_level, status, company_id FROM users WHERE id = $1`,
          [finalStoreOwnerId]
        );

        if (userData) {
          const firstName = userData.name?.split(' ')[0] || userData.name || '';
          const lastName = userData.name?.split(' ').slice(1).join(' ') || '';

          const { data: newStaff, error: staffCreateErr } = await insert('staff', {
            user_id: userData.id,
            company_id: userData.company_id || companyId,
            first_name: firstName,
            last_name: lastName,
            email: userData.email,
            tier_level: 6,
            role: 'Warehouse Manager',
            mobile: '',
            status: 'active'
          });

          if (staffCreateErr) {
            console.error('Error creating staff record for store owner:', staffCreateErr);
            return res.status(400).json({
              success: false,
              message: 'Failed to create staff record for selected warehouse manager. Please create them as staff first.'
            });
          }

          // Use the new staff ID for the foreign key
          finalStoreOwnerId = newStaff.id;
          console.log(`Created staff record (id: ${newStaff.id}) for user (id: ${userData.id})`);
        } else {
          return res.status(400).json({
            success: false,
            message: 'Selected warehouse manager not found.'
          });
        }
      }
    }

    const insertData = {
      company_id: companyId,
      name,
      branch_code: normalizedBranchCode,
      address_json: address_json || null,
      is_active: is_active !== undefined ? is_active : true,
      is_warehouse: is_warehouse || false,
      store_owner_id: finalStoreOwnerId,
      store_owner_email: store_owner_email || null,
      is_franchise: is_franchise || false,
      franchise_owner_id: franchise_owner_id || null,
      franchise_name: franchise_name || null
    };

    const { data, error } = await insert('locations', insertData);

    if (error) throw error;

    // If store owner is assigned, update their staff record to link to this location
    if (finalStoreOwnerId) {
      await updateOne(
        'staff',
        { location_id: data.id },
        'id = $1 AND company_id = $2',
        [finalStoreOwnerId, companyId]
      );

      // Also create a location_staff_assignment record
      try {
        await upsert(
          'location_staff_assignments',
          {
            company_id: companyId,
            location_id: data.id,
            staff_id: finalStoreOwnerId,
            role: 'owner',
            is_primary: true,
            assigned_by: userId
          },
          ['location_id', 'staff_id']
        );
      } catch (assignErr) {
        console.warn('Could not create location_staff_assignment:', assignErr.message);
      }
    }

    // Log activity
    await insert('user_activity_log', {
      user_id: userId,
      company_id: companyId,
      location_id: data.id,
      activity_type: 'CREATE',
      module: 'locations',
      action: 'create',
      record_id: data.id,
      new_values: data,
      tier_level: 1
    });

    res.status(201).json({
      success: true,
      message: is_warehouse ? 'Warehouse created successfully' : 'Location created successfully',
      data
    });
  } catch (error) {
    console.error('Error creating location:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create location',
      error: error.message
    });
  }
};

// @desc    Update location
// @route   PUT /tier1/locations/:id
// @access  Tier 1 only
exports.updateLocation = async (req, res) => {
  try {
    // Helper to safely handle integer fields that might come through as empty strings
    const normalizeInteger = (value) => {
      if (value === undefined || value === null || value === '') return null;
      const parsed = parseInt(value, 10);
      return Number.isNaN(parsed) ? null : parsed;
    };

    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const {
      name,
      branch_code,
      address_json,
      time_zone,
      bays_count,
      is_active,
      is_warehouse,
      store_owner_id,
      store_owner_email,
      is_franchise,
      franchise_owner_id,
      franchise_name
    } = req.body;

    // Get old values for audit log
    const { data: oldData } = await queryOne(
      `SELECT * FROM locations WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!oldData) {
      return res.status(404).json({
        success: false,
        message: 'Location not found'
      });
    }

    // Check if branch_code already exists (if changing)
    const normalizedBranchCode = branch_code !== undefined
      ? (branch_code?.toString().trim().toUpperCase() || null)
      : undefined;

    if (normalizedBranchCode && normalizedBranchCode !== oldData.branch_code) {
      const { data: existing } = await queryMaybeOne(
        `SELECT id FROM locations WHERE company_id = $1 AND branch_code = $2 AND id <> $3`,
        [companyId, normalizedBranchCode, id]
      );

      if (existing) {
        return res.status(400).json({
          success: false,
          message: 'Location code already exists for this company'
        });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (normalizedBranchCode !== undefined) updateData.branch_code = normalizedBranchCode;
    if (address_json !== undefined) updateData.address_json = address_json;
    if (time_zone !== undefined) updateData.time_zone = time_zone;
    if (bays_count !== undefined) updateData.bays_count = normalizeInteger(bays_count);
    if (is_active !== undefined) updateData.is_active = is_active;
    if (is_warehouse !== undefined) updateData.is_warehouse = is_warehouse;
    if (store_owner_id !== undefined) updateData.store_owner_id = normalizeInteger(store_owner_id);
    if (store_owner_email !== undefined) updateData.store_owner_email = store_owner_email;
    if (is_franchise !== undefined) updateData.is_franchise = is_franchise;
    if (franchise_owner_id !== undefined) updateData.franchise_owner_id = normalizeInteger(franchise_owner_id);
    if (franchise_name !== undefined) updateData.franchise_name = franchise_name;

    const { data, error } = await updateOne(
      'locations',
      updateData,
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    // Handle store owner assignment changes
    if (store_owner_id !== undefined && store_owner_id !== oldData.store_owner_id) {
      // Remove old owner's assignment if exists
      if (oldData.store_owner_id) {
        await remove(
          'location_staff_assignments',
          'location_id = $1 AND staff_id = $2 AND role = $3',
          [id, oldData.store_owner_id, 'owner']
        );
      }

      // Add new owner's assignment
      if (store_owner_id) {
        await updateOne(
          'staff',
          { location_id: id },
          'id = $1 AND company_id = $2',
          [store_owner_id, companyId]
        );

        await upsert(
          'location_staff_assignments',
          {
            company_id: companyId,
            location_id: id,
            staff_id: store_owner_id,
            role: 'owner',
            is_primary: true,
            assigned_by: userId
          },
          ['location_id', 'staff_id']
        );
      }
    }

    // Log activity
    await insert('user_activity_log', {
      user_id: userId,
      company_id: companyId,
      location_id: id,
      activity_type: 'UPDATE',
      module: 'locations',
      action: 'update',
      record_id: id,
      old_values: oldData,
      new_values: data,
      tier_level: 1
    });

    res.json({
      success: true,
      message: data.is_warehouse ? 'Warehouse updated successfully' : 'Location updated successfully',
      data
    });
  } catch (error) {
    console.error('Error updating location:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update location',
      error: error.message
    });
  }
};

// @desc    Delete location
// @route   DELETE /tier1/locations/:id
// @access  Tier 1 only
exports.deleteLocation = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;

    // Get location data for audit log
    const { data: locationData } = await queryOne(
      `SELECT * FROM locations WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!locationData) {
      return res.status(404).json({
        success: false,
        message: 'Location not found'
      });
    }

    // Check if location has associated bays
    const { data: bays } = await query(
      `SELECT id FROM bays WHERE location_id = $1`,
      [id]
    );

    if (bays && bays.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete location with existing bays. Please delete or reassign bays first.',
        bays_count: bays.length
      });
    }

    const { error } = await remove(
      'locations',
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    // Log activity
    await insert('user_activity_log', {
      user_id: userId,
      company_id: companyId,
      location_id: id,
      activity_type: 'DELETE',
      module: 'locations',
      action: 'delete',
      record_id: id,
      old_values: locationData,
      tier_level: 1
    });

    res.json({
      success: true,
      message: 'Location deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting location:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete location',
      error: error.message
    });
  }
};

// @desc    Toggle location active status
// @route   PATCH /tier1/locations/:id/toggle
// @access  Tier 1 only
exports.toggleLocationStatus = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;

    // Get current location
    const { data: location } = await queryOne(
      `SELECT is_active FROM locations WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!location) {
      return res.status(404).json({
        success: false,
        message: 'Location not found'
      });
    }

    // Toggle status
    const { data, error } = await updateOne(
      'locations',
      { is_active: !location.is_active },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: `Location ${data.is_active ? 'activated' : 'deactivated'} successfully`,
      data
    });
  } catch (error) {
    console.error('Error toggling location status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to toggle location status',
      error: error.message
    });
  }
};

// @desc    Get staff assigned to a location
// @route   GET /tier1/locations/:id/staff
// @access  Tier 1+
exports.getLocationStaff = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    // Verify location exists
    const { data: location, error: locError } = await queryOne(
      `SELECT id, name, is_warehouse FROM locations WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (locError || !location) {
      return res.status(404).json({
        success: false,
        message: 'Location not found'
      });
    }

    const result = [];
    const seenStaffIds = new Set();

    // 1) location_staff_assignments (fetch rows first, then staff — avoids broken PostgREST embeds)
    const { data: assignments, error: assignErr } = await query(
      `SELECT id, staff_id, role, is_primary, assigned_at, notes, is_active
       FROM location_staff_assignments
       WHERE location_id = $1 AND company_id = $2 AND is_active = true
       ORDER BY assigned_at DESC`,
      [id, companyId]
    );

    if (assignErr && assignErr.code !== '42P01') throw assignErr;

    const assignList = assignments || [];
    const assignStaffIds = [...new Set(assignList.map((a) => a.staff_id).filter(Boolean))];

    let staffById = {};
    if (assignStaffIds.length > 0) {
      const { data: staffRows, error: staffErr } = await query(
        `SELECT id, first_name, last_name, tier_level, role, mobile, email, status, profile_pic
         FROM staff
         WHERE company_id = $1 AND id = ANY($2::int[])`,
        [companyId, assignStaffIds]
      );

      if (staffErr) throw staffErr;
      (staffRows || []).forEach((s) => {
        staffById[s.id] = s;
      });
    }

    for (const a of assignList) {
      seenStaffIds.add(a.staff_id);
      result.push({
        id: a.id,
        staff_id: a.staff_id,
        role: a.role,
        is_primary: a.is_primary,
        assigned_at: a.assigned_at,
        notes: a.notes,
        is_active: a.is_active,
        staff: staffById[a.staff_id] || null
      });
    }

    // 2) Staff with location_id on the staff row (legacy / primary home location)
    const { data: directStaff, error: directError } = await query(
      `SELECT id, first_name, last_name, tier_level, role, mobile, email, status, profile_pic
       FROM staff
       WHERE location_id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (directError && directError.code !== '42P01') throw directError;

    for (const s of directStaff || []) {
      if (seenStaffIds.has(s.id)) continue;
      seenStaffIds.add(s.id);
      result.push({
        id: `direct-${s.id}`,
        staff_id: s.id,
        role: s.role || 'staff',
        is_primary: true,
        assigned_at: null,
        notes: null,
        is_active: true,
        staff: s
      });
    }

    // 3) Franchise staff scoped via franchise_location_id
    const { data: franchiseStaff, error: frErr } = await query(
      `SELECT id, first_name, last_name, tier_level, role, mobile, email, status, profile_pic
       FROM staff
       WHERE franchise_location_id = $1 AND company_id = $2`,
      [id, companyId]
    );

    let franchiseList = [];
    if (!frErr) {
      franchiseList = franchiseStaff || [];
    } else if (frErr.code === '42703') {
      franchiseList = [];
    } else {
      throw frErr;
    }

    for (const s of franchiseList) {
      if (seenStaffIds.has(s.id)) continue;
      seenStaffIds.add(s.id);
      result.push({
        id: `franchise-${s.id}`,
        staff_id: s.id,
        role: s.role || 'staff',
        is_primary: true,
        assigned_at: null,
        notes: null,
        is_active: true,
        staff: s
      });
    }

    res.json({
      success: true,
      location,
      staff: result,
      count: result.length
    });
  } catch (error) {
    console.error('Error fetching location staff:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch location staff',
      error: error.message
    });
  }
};

// @desc    Assign staff to a location
// @route   POST /tier1/locations/:id/staff
// @access  Tier 1 only
exports.assignStaffToLocation = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { staff_id, role = 'staff', is_primary = false, notes } = req.body;

    if (!staff_id) {
      return res.status(400).json({
        success: false,
        message: 'Staff ID is required'
      });
    }

    // Verify location exists
    const { data: location, error: locError } = await queryOne(
      `SELECT id, name, is_warehouse FROM locations WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (locError || !location) {
      return res.status(404).json({
        success: false,
        message: 'Location not found'
      });
    }

    // Verify staff exists
    const { data: staff, error: staffError } = await queryOne(
      `SELECT id, first_name, last_name FROM staff WHERE id = $1 AND company_id = $2`,
      [staff_id, companyId]
    );

    if (staffError || !staff) {
      return res.status(404).json({
        success: false,
        message: 'Staff member not found'
      });
    }

    // Create or update assignment
    const { data: assignment, error } = await upsert(
      'location_staff_assignments',
      {
        company_id: companyId,
        location_id: id,
        staff_id,
        role,
        is_primary,
        notes,
        assigned_by: userId,
        is_active: true,
        updated_at: new Date().toISOString()
      },
      ['location_id', 'staff_id']
    );

    if (error) throw error;

    // If this is an owner role, update the location's store_owner_id
    if (role === 'owner') {
      await updateOne(
        'locations',
        { store_owner_id: staff_id },
        'id = $1',
        [id]
      );
    }

    // Update staff's location_id if this is their primary assignment
    if (is_primary) {
      await updateOne(
        'staff',
        { location_id: id },
        'id = $1',
        [staff_id]
      );
    }

    // Log activity
    await insert('user_activity_log', {
      user_id: userId,
      company_id: companyId,
      location_id: id,
      activity_type: 'CREATE',
      module: 'location_staff_assignments',
      action: 'assign',
      record_id: assignment.id,
      new_values: { staff_id, staff_name: `${staff.first_name} ${staff.last_name}`, location_name: location.name, role },
      tier_level: 1
    });

    res.status(201).json({
      success: true,
      message: `${staff.first_name} ${staff.last_name} assigned to ${location.name} successfully`,
      assignment
    });
  } catch (error) {
    console.error('Error assigning staff to location:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to assign staff to location',
      error: error.message
    });
  }
};

// @desc    Remove staff from a location
// @route   DELETE /tier1/locations/:id/staff/:staffId
// @access  Tier 1 only
exports.removeStaffFromLocation = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id, staffId } = req.params;

    // Get current assignment (may not exist for directly-linked staff)
    const { data: assignment } = await queryOne(
      `SELECT lsa.*,
        json_build_object('first_name', s.first_name, 'last_name', s.last_name) AS staff
       FROM location_staff_assignments lsa
       LEFT JOIN staff s ON s.id = lsa.staff_id
       WHERE lsa.location_id = $1 AND lsa.staff_id = $2 AND lsa.company_id = $3`,
      [id, staffId, companyId]
    );

    let staffName = { first_name: '', last_name: '' };

    if (assignment) {
      // Delete from assignments table
      const { error } = await remove(
        'location_staff_assignments',
        'location_id = $1 AND staff_id = $2 AND company_id = $3',
        [id, staffId, companyId]
      );

      if (error) throw error;
      staffName = assignment.staff || staffName;
    } else {
      // No assignment record — check staff.location_id or staff.franchise_location_id
      const { data: directStaff, error: staffFetchError } = await queryOne(
        `SELECT id, first_name, last_name, location_id, franchise_location_id
         FROM staff
         WHERE id = $1 AND company_id = $2`,
        [staffId, companyId]
      );

      const atThisLocation =
        directStaff &&
        (String(directStaff.location_id) === String(id) ||
          String(directStaff.franchise_location_id) === String(id));

      if (staffFetchError || !directStaff || !atThisLocation) {
        return res.status(404).json({
          success: false,
          message: 'Staff assignment not found'
        });
      }

      const updates = {};
      if (String(directStaff.location_id) === String(id)) {
        updates.location_id = null;
      }
      if (String(directStaff.franchise_location_id) === String(id)) {
        updates.franchise_location_id = null;
      }

      const { error: clearError } = await updateOne(
        'staff',
        updates,
        'id = $1 AND company_id = $2',
        [staffId, companyId]
      );

      if (clearError) throw clearError;
      staffName = directStaff;
    }

    // If this was an owner, clear the store_owner_id from location
    if (assignment?.role === 'owner') {
      await updateOne(
        'locations',
        { store_owner_id: null },
        'id = $1 AND store_owner_id = $2',
        [id, staffId]
      );
    }

    // Log activity
    await insert('user_activity_log', {
      user_id: userId,
      company_id: companyId,
      location_id: id,
      activity_type: 'DELETE',
      module: 'location_staff_assignments',
      action: 'remove',
      record_id: assignment?.id || null,
      old_values: { staff_id: staffId, staff_name: `${staffName.first_name} ${staffName.last_name}` },
      tier_level: 1
    });

    res.json({
      success: true,
      message: 'Staff removed from location successfully'
    });
  } catch (error) {
    console.error('Error removing staff from location:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to remove staff from location',
      error: error.message
    });
  }
};

// @desc    Get available staff for location assignment (Tier 6 staff)
// @route   GET /tier1/locations/available-staff
// @access  Tier 1+
exports.getAvailableStaffForAssignment = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { tier_level, exclude_location_id } = req.query;

    // First try to get from staff table
    const staffParts = ['company_id = $1', "status = 'active'"];
    const staffParams = [companyId];

    // Filter by tier level if provided (e.g., tier_level=6 for Store Owners)
    if (tier_level) {
      staffParams.push(parseInt(tier_level, 10));
      staffParts.push(`tier_level = $${staffParams.length}`);
    }

    const { data: staffData, error: staffError } = await query(
      `SELECT id, first_name, last_name, tier_level, role, mobile, email, status, profile_pic, location_id
       FROM staff
       WHERE ${staffParts.join(' AND ')}
       ORDER BY first_name`,
      staffParams
    );

    if (staffError) {
      console.error('Error fetching from staff table:', staffError);
    }

    let allStaff = staffData || [];

    // If looking for Tier 6 and no staff found, also check users table
    // (Tier 6 might be created via superadmin and stored in users table)
    if (tier_level === '6' && allStaff.length === 0) {
      const { data: usersData, error: usersError } = await query(
        `SELECT id, name, email, tier_level, status, company_id
         FROM users
         WHERE company_id = $1 AND tier_level = 6 AND status = 'active'
         ORDER BY name`,
        [companyId]
      );

      if (!usersError && usersData && usersData.length > 0) {
        // Transform users data to match staff format
        const usersAsStaff = usersData.map(user => ({
          id: user.id,
          first_name: user.name?.split(' ')[0] || user.name,
          last_name: user.name?.split(' ').slice(1).join(' ') || '',
          tier_level: user.tier_level,
          role: 'Warehouse Manager',
          email: user.email,
          status: user.status,
          location_id: null
        }));
        allStaff = usersAsStaff;
      }
    }

    // Hide people already tied to this location (assignments + staff.location_id + franchise_location_id)
    if (exclude_location_id) {
      const excluded = new Set();
      const { data: asgRows, error: asgErr } = await query(
        `SELECT staff_id FROM location_staff_assignments
         WHERE location_id = $1 AND company_id = $2 AND is_active = true`,
        [exclude_location_id, companyId]
      );
      if (!asgErr && asgRows) {
        asgRows.forEach((a) => excluded.add(a.staff_id));
      }

      const { data: byLoc } = await query(
        `SELECT id FROM staff WHERE company_id = $1 AND location_id = $2`,
        [companyId, exclude_location_id]
      );
      (byLoc || []).forEach((s) => excluded.add(s.id));

      const { data: byFr, error: frExErr } = await query(
        `SELECT id FROM staff WHERE company_id = $1 AND franchise_location_id = $2`,
        [companyId, exclude_location_id]
      );
      if (!frExErr && byFr) {
        byFr.forEach((s) => excluded.add(s.id));
      }

      allStaff = allStaff.filter((s) => !excluded.has(s.id));
    }

    res.json({
      success: true,
      staff: allStaff,
      count: allStaff.length
    });
  } catch (error) {
    console.error('Error fetching available staff:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch available staff',
      error: error.message
    });
  }
};

// @desc    Get all warehouses
// @route   GET /tier1/locations/warehouses
// @access  Tier 1+
exports.getWarehouses = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data: warehouses, error } = await query(
      `SELECT ${WAREHOUSE_LIST_SELECT}
       FROM locations l
       LEFT JOIN staff so ON so.id = l.store_owner_id
       WHERE l.company_id = $1 AND l.is_warehouse = true
       ORDER BY l.name`,
      [companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      warehouses: warehouses || [],
      count: warehouses?.length || 0
    });
  } catch (error) {
    console.error('Error fetching warehouses:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch warehouses',
      error: error.message
    });
  }
};
