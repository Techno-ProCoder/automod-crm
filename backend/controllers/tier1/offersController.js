const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");
const { createNotification, NOTIFICATION_TYPES, SEVERITY } = require("../../utils/notificationHelper");
const { isFranchiseScoped } = require("../../utils/franchiseScope");

const getOffers = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id, active_only = "true" } = req.query;

    let sql = `SELECT o.*, s.name AS service_name
      FROM offers o
      LEFT JOIN services s ON s.id = o.service_id
      WHERE o.company_id = $1`;
    const params = [companyId];
    let idx = 2;

    if (isFranchiseScoped(req.user)) {
      sql += ` AND (o.location_id = $${idx++} OR o.location_id IS NULL)`;
      params.push(req.user.locationId);
    } else if (location_id && location_id !== "null") {
      sql += ` AND (o.location_id = $${idx++} OR o.location_id IS NULL)`;
      params.push(location_id);
    }
    if (active_only === "true") {
      sql += ` AND o.is_active = true`;
    }
    sql += ` ORDER BY o.name`;

    const { data: offers, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, offers: offers || [], count: offers?.length || 0 });
  } catch (error) {
    console.error("Error fetching offers:", error);
    res.status(500).json({ success: false, message: "Failed to fetch offers", error: error.message });
  }
};

const getOfferById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: offer, error } = await queryOne(
      `SELECT * FROM offers WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (error || !offer) {
      return res.status(404).json({ success: false, message: "Offer not found" });
    }

    res.json({ success: true, offer });
  } catch (error) {
    console.error("Error fetching offer:", error);
    res.status(500).json({ success: false, message: "Failed to fetch offer", error: error.message });
  }
};

const createOffer = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const {
      name, description, offer_type, service_id, discount_value,
      location_id, valid_days, is_active = true,
    } = req.body;

    if (!name || !offer_type) {
      return res.status(400).json({ success: false, message: "Name and offer_type are required" });
    }

    const allowed = ["free_service", "discount_percent", "discount_fixed", "other"];
    if (!allowed.includes(offer_type)) {
      return res.status(400).json({
        success: false,
        message: "offer_type must be one of: free_service, discount_percent, discount_fixed, other",
      });
    }
    if (offer_type === "free_service" && !service_id) {
      return res.status(400).json({ success: false, message: "service_id is required for free_service offers" });
    }
    if ((offer_type === "discount_percent" || offer_type === "discount_fixed") && (discount_value == null || discount_value === "")) {
      return res.status(400).json({ success: false, message: "discount_value is required for discount offers" });
    }

    if (location_id) {
      const { data: loc } = await queryOne(
        `SELECT id FROM locations WHERE id = $1 AND company_id = $2`,
        [location_id, companyId]
      );
      if (!loc) {
        return res.status(400).json({ success: false, message: "Invalid or unauthorized location_id" });
      }
    }

    const { data: offer, error } = await insert("offers", {
      company_id: companyId,
      location_id: location_id || null,
      name,
      description: description || null,
      offer_type,
      service_id: offer_type === "free_service" ? service_id : null,
      discount_value: discount_value != null && discount_value !== "" ? Number(discount_value) : null,
      valid_days: valid_days != null && valid_days !== "" ? Number(valid_days) : null,
      is_active: !!is_active,
      created_by: userId,
    });
    if (error) throw error;

    res.status(201).json({ success: true, offer });
  } catch (error) {
    console.error("Error creating offer:", error);
    res.status(500).json({ success: false, message: "Failed to create offer", error: error.message });
  }
};

const updateOffer = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const {
      name, description, offer_type, service_id, discount_value,
      location_id, valid_days, is_active,
    } = req.body;

    const { data: existing } = await queryOne(
      `SELECT id FROM offers WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!existing) {
      return res.status(404).json({ success: false, message: "Offer not found" });
    }

    const allowed = ["free_service", "discount_percent", "discount_fixed", "other"];
    if (offer_type != null && !allowed.includes(offer_type)) {
      return res.status(400).json({
        success: false,
        message: "offer_type must be one of: free_service, discount_percent, discount_fixed, other",
      });
    }

    const updates = { updated_at: new Date().toISOString() };
    if (name !== undefined) updates.name = name;
    if (description !== undefined) updates.description = description;
    if (offer_type !== undefined) updates.offer_type = offer_type;
    if (service_id !== undefined) updates.service_id = offer_type === "free_service" ? service_id : null;
    if (discount_value !== undefined) {
      updates.discount_value = discount_value != null && discount_value !== "" ? Number(discount_value) : null;
    }
    if (location_id !== undefined) updates.location_id = location_id || null;
    if (valid_days !== undefined) updates.valid_days = valid_days != null && valid_days !== "" ? Number(valid_days) : null;
    if (is_active !== undefined) updates.is_active = !!is_active;

    const { data: offer, error } = await updateOne("offers", updates, "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    res.json({ success: true, offer });
  } catch (error) {
    console.error("Error updating offer:", error);
    res.status(500).json({ success: false, message: "Failed to update offer", error: error.message });
  }
};

const deleteOffer = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { error } = await remove("offers", "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    res.json({ success: true, message: "Offer deleted" });
  } catch (error) {
    console.error("Error deleting offer:", error);
    res.status(500).json({ success: false, message: "Failed to delete offer", error: error.message });
  }
};

const getCustomerOffers = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { customerId } = req.params;
    const includeDepleted = req.query.include_depleted === "1" || req.query.include_depleted === "true";

    let sql = `SELECT co.id, co.offer_id, co.quantity, co.remaining, co.earned_from_job_id, co.earned_at,
                      o.id AS o_id, o.name, o.description, o.offer_type, o.service_id, o.discount_value, o.valid_days
               FROM customer_offers co
               LEFT JOIN offers o ON o.id = co.offer_id
               WHERE co.company_id = $1 AND co.customer_id = $2`;
    const params = [companyId, customerId];
    if (!includeDepleted) {
      sql += ` AND co.remaining > 0`;
    }
    sql += ` ORDER BY co.earned_at DESC`;

    const { data: rows, error } = await query(sql, params);
    if (error) throw error;

    const list = (rows || []).map((r) => ({
      id: r.id,
      offer_id: r.offer_id,
      quantity: r.quantity,
      remaining: r.remaining,
      earned_from_job_id: r.earned_from_job_id,
      earned_at: r.earned_at,
      name: r.name,
      description: r.description,
      offer_type: r.offer_type,
      service_id: r.service_id,
      discount_value: r.discount_value,
      valid_days: r.valid_days,
    }));

    res.json({ success: true, customer_offers: list, count: list.length });
  } catch (error) {
    console.error("Error fetching customer offers:", error);
    res.status(500).json({ success: false, message: "Failed to fetch customer offers", error: error.message });
  }
};

const grantOfferToCustomer = async (req, res) => {
  try {
    const { companyId, name: userName, tierLevel } = req.user;
    const { customer_id, offer_id, quantity = 1, earned_from_job_id, reward_note } = req.body;

    if (!customer_id || !offer_id) {
      return res.status(400).json({ success: false, message: "customer_id and offer_id are required" });
    }

    const qty = Math.max(1, parseInt(quantity, 10) || 1);

    const { data: offer } = await queryOne(
      `SELECT id, name FROM offers WHERE id = $1 AND company_id = $2 AND is_active = true`,
      [offer_id, companyId]
    );
    if (!offer) {
      return res.status(404).json({ success: false, message: "Offer not found or inactive" });
    }

    const { data: customer } = await queryOne(
      `SELECT id, name FROM customers WHERE id = $1 AND company_id = $2`,
      [customer_id, companyId]
    );
    if (!customer) {
      return res.status(404).json({ success: false, message: "Customer not found" });
    }

    const { data: co, error } = await insert("customer_offers", {
      company_id: companyId,
      customer_id,
      offer_id,
      quantity: qty,
      remaining: qty,
      earned_from_job_id: earned_from_job_id || null,
      reward_note: reward_note && String(reward_note).trim() ? String(reward_note).trim() : null,
    });
    if (error) throw error;

    const jobIdNum = earned_from_job_id != null && earned_from_job_id !== "" ? parseInt(earned_from_job_id, 10) : NaN;
    if (Number.isFinite(jobIdNum)) {
      const { error: jrErr } = await insert("job_offer_rewards", {
        company_id: companyId,
        job_id: jobIdNum,
        customer_offer_id: co.id,
        offer_id,
        offer_name: offer.name,
        quantity: qty,
      });
      if (jrErr) console.error("job_offer_rewards insert (non-fatal):", jrErr.message);
    }

    const tier = Number(tierLevel);
    const jobId = earned_from_job_id || co.earned_from_job_id;
    const tierLabel = tier === 1 ? "Tier 1" : tier === 11 ? "Tier 1A" : tier === 2 ? "Tier 2" : tier === 3 ? "Tier 3" : tier === 4 ? "Tier 4" : "User";
    const message = `${userName || "User"} (${tierLabel}) rewarded offer "${offer.name}" to customer "${customer.name}"${jobId ? ` for job #${jobId}` : ""}${reward_note && String(reward_note).trim() ? ` — ${String(reward_note).trim()}` : ""}.`;
    const offerNotif = await createNotification({
      companyId,
      targetTierLevels: [1, 2],
      type: NOTIFICATION_TYPES.OFFER_REWARDED,
      message,
      severity: SEVERITY.MEDIUM,
      actionLink: jobId ? "/tier1/jobs" : null,
      jobId: jobId || undefined,
    });
    if (!offerNotif?.success) console.warn("Offer rewarded notification failed:", offerNotif?.error);

    res.status(201).json({ success: true, customer_offer: co });
  } catch (error) {
    console.error("Error granting offer to customer:", error);
    res.status(500).json({ success: false, message: "Failed to grant offer", error: error.message });
  }
};

const useCustomerOffer = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { customerOfferId } = req.params;
    const { job_id } = req.body || {};

    const { data: co, error: fetchErr } = await queryOne(
      `SELECT id, remaining, customer_id, offer_id FROM customer_offers
       WHERE id = $1 AND company_id = $2`,
      [customerOfferId, companyId]
    );
    if (fetchErr || !co) {
      return res.status(404).json({ success: false, message: "Customer offer not found" });
    }
    if (co.remaining < 1) {
      return res.status(400).json({ success: false, message: "No remaining uses for this offer" });
    }

    const newRemaining = co.remaining - 1;

    const { data: offerRow } = await queryOne(
      `SELECT name FROM offers WHERE id = $1 AND company_id = $2`,
      [co.offer_id, companyId]
    );
    const offerName = offerRow?.name || "Offer";

    const { error: updateErr } = await updateOne(
      "customer_offers",
      { remaining: newRemaining, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [customerOfferId, companyId]
    );
    if (updateErr) throw updateErr;

    const jobIdNum = job_id != null && job_id !== "" ? parseInt(job_id, 10) : NaN;
    if (Number.isFinite(jobIdNum)) {
      const { error: redErr } = await insert("job_offer_redemptions", {
        company_id: companyId,
        job_id: jobIdNum,
        customer_offer_id: customerOfferId,
        offer_name: offerName,
      });
      if (redErr) console.error("job_offer_redemptions insert (non-fatal):", redErr.message);
    }

    res.json({ success: true, message: "Offer used", remaining: newRemaining });
  } catch (error) {
    console.error("Error using customer offer:", error);
    res.status(500).json({ success: false, message: "Failed to use offer", error: error.message });
  }
};

const getOfferRedemptionsForJob = async (req, res) => {
  try {
    const { companyId } = req.user;
    const jobId = parseInt(req.params.jobId, 10);
    if (!Number.isFinite(jobId)) {
      return res.status(400).json({ success: false, message: "Invalid job id" });
    }

    const { data: rows, error } = await query(
      `SELECT id, job_id, customer_offer_id, offer_name, created_at
       FROM job_offer_redemptions
       WHERE company_id = $1 AND job_id = $2
       ORDER BY id ASC`,
      [companyId, jobId]
    );
    if (error) throw error;

    res.json({ success: true, redemptions: rows || [] });
  } catch (error) {
    console.error("Error fetching job offer redemptions:", error);
    res.status(500).json({ success: false, message: "Failed to fetch offer redemptions for job", error: error.message });
  }
};

const getOfferRewardsForJob = async (req, res) => {
  try {
    const { companyId } = req.user;
    const jobId = parseInt(req.params.jobId, 10);
    if (!Number.isFinite(jobId)) {
      return res.status(400).json({ success: false, message: "Invalid job id" });
    }

    const { data: rows, error } = await query(
      `SELECT id, job_id, customer_offer_id, offer_id, offer_name, quantity, created_at
       FROM job_offer_rewards
       WHERE company_id = $1 AND job_id = $2
       ORDER BY id ASC`,
      [companyId, jobId]
    );
    if (error) throw error;

    res.json({ success: true, rewards: rows || [] });
  } catch (error) {
    console.error("Error fetching job offer rewards:", error);
    res.status(500).json({ success: false, message: "Failed to fetch offer rewards for job", error: error.message });
  }
};

module.exports = {
  getOffers,
  getOfferById,
  createOffer,
  updateOffer,
  deleteOffer,
  getCustomerOffers,
  grantOfferToCustomer,
  useCustomerOffer,
  getOfferRedemptionsForJob,
  getOfferRewardsForJob,
};
