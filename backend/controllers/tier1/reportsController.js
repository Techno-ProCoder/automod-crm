const { query, queryOne, queryMaybeOne, insert, remove } = require("../../utils/pg");

async function resolveReportsLocationFilter(req, res) {
  const { companyId } = req.user;
  const raw = (req.query.location_id ?? "").toString().trim();
  if (!raw || raw.toLowerCase() === "all") {
    return { locationId: null };
  }
  const { data: loc, error } = await queryMaybeOne(
    `SELECT id FROM locations WHERE id = $1 AND company_id = $2`,
    [raw, companyId]
  );
  if (error || !loc) {
    res.status(400).json({
      success: false,
      message: "Invalid or unknown location_id",
    });
    return null;
  }
  return { locationId: raw };
}

function appendLocationFilter(parts, params, locationId, alias = "") {
  if (!locationId) return;
  const col = alias ? `${alias}.location_id` : "location_id";
  params.push(locationId);
  parts.push(`${col} = $${params.length}`);
}

const REPORT_USER_EMBED = `
  json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS users`;

exports.getStorePulseAnalytics = async (req, res) => {
  try {
    const { companyId } = req.user;
    const scope = await resolveReportsLocationFilter(req, res);
    if (!scope) return;
    const { locationId } = scope;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const last7Days = new Date(today);
    last7Days.setDate(last7Days.getDate() - 7);

    const todayParts = ["company_id = $1", "created_at >= $2"];
    const todayParams = [companyId, today.toISOString()];
    appendLocationFilter(todayParts, todayParams, locationId);
    const { data: todayJobs, error: todayJobsError } = await query(
      `SELECT * FROM jobs WHERE ${todayParts.join(" AND ")}`,
      todayParams
    );
    if (todayJobsError) throw todayJobsError;

    const yParts = [
      "company_id = $1",
      "created_at >= $2",
      "created_at < $3",
    ];
    const yParams = [companyId, yesterday.toISOString(), today.toISOString()];
    appendLocationFilter(yParts, yParams, locationId);
    const { data: yesterdayJobs, error: yesterdayJobsError } = await query(
      `SELECT * FROM jobs WHERE ${yParts.join(" AND ")}`,
      yParams
    );
    if (yesterdayJobsError) throw yesterdayJobsError;

    const activeParts = ["company_id = $1", "status = ANY($2::text[])"];
    const activeParams = [companyId, ["in_progress", "waiting"]];
    appendLocationFilter(activeParts, activeParams, locationId);
    const { data: activeCountRow, error: activeJobsError } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM jobs WHERE ${activeParts.join(" AND ")}`,
      activeParams
    );
    if (activeJobsError) throw activeJobsError;

    const compTodayParts = [
      "company_id = $1",
      "status = $2",
      "updated_at >= $3",
    ];
    const compTodayParams = [companyId, "completed", today.toISOString()];
    appendLocationFilter(compTodayParts, compTodayParams, locationId);
    const { data: completedTodayRow, error: completedTodayError } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM jobs WHERE ${compTodayParts.join(" AND ")}`,
      compTodayParams
    );
    if (completedTodayError) throw completedTodayError;

    const compYParts = [
      "company_id = $1",
      "status = $2",
      "updated_at >= $3",
      "updated_at < $4",
    ];
    const compYParams = [
      companyId,
      "completed",
      yesterday.toISOString(),
      today.toISOString(),
    ];
    appendLocationFilter(compYParts, compYParams, locationId);
    const { data: completedYesterdayRow, error: completedYesterdayError } =
      await queryOne(
        `SELECT COUNT(*)::int AS count FROM jobs WHERE ${compYParts.join(" AND ")}`,
        compYParams
      );
    if (completedYesterdayError) throw completedYesterdayError;

    const last7Parts = ["company_id = $1", "created_at >= $2"];
    const last7Params = [companyId, last7Days.toISOString()];
    appendLocationFilter(last7Parts, last7Params, locationId);
    const { data: last7DaysJobs, error: last7DaysJobsError } = await query(
      `SELECT * FROM jobs WHERE ${last7Parts.join(" AND ")}`,
      last7Params
    );
    if (last7DaysJobsError) throw last7DaysJobsError;

    const invTodayParts = ["company_id = $1", "created_at >= $2"];
    const invTodayParams = [companyId, today.toISOString()];
    appendLocationFilter(invTodayParts, invTodayParams, locationId, "i");
    const { data: todayInvoices, error: todayInvoicesError } = await query(
      `SELECT i.total,
        COALESCE(
          (SELECT json_agg(json_build_object('amount', p.amount))
           FROM payments p WHERE p.invoice_id = i.id),
          '[]'::json
        ) AS payments
       FROM invoices i
       WHERE ${invTodayParts.join(" AND ")}`,
      invTodayParams
    );
    if (todayInvoicesError) throw todayInvoicesError;

    const invYParts = [
      "company_id = $1",
      "created_at >= $2",
      "created_at < $3",
    ];
    const invYParams = [companyId, yesterday.toISOString(), today.toISOString()];
    appendLocationFilter(invYParts, invYParams, locationId, "i");
    const { data: yesterdayInvoices, error: yesterdayInvoicesError } = await query(
      `SELECT total FROM invoices i WHERE ${invYParts.join(" AND ")}`,
      invYParams
    );
    if (yesterdayInvoicesError) throw yesterdayInvoicesError;

    const totalJobsToday = todayJobs?.length || 0;
    const totalJobsYesterday = yesterdayJobs?.length || 0;
    const jobsDelta =
      totalJobsYesterday > 0
        ? (((totalJobsToday - totalJobsYesterday) / totalJobsYesterday) * 100).toFixed(1)
        : totalJobsToday > 0
          ? "100.0"
          : "0.0";

    const jobsCompletedToday = completedTodayRow?.count || 0;
    const jobsCompletedYesterday = completedYesterdayRow?.count || 0;
    const completedDelta =
      jobsCompletedYesterday > 0
        ? (
            ((jobsCompletedToday - jobsCompletedYesterday) / jobsCompletedYesterday) *
            100
          ).toFixed(1)
        : jobsCompletedToday > 0
          ? "100.0"
          : "0.0";

    const revenueToday =
      todayInvoices?.reduce((sum, inv) => sum + (parseFloat(inv.total) || 0), 0) || 0;
    const revenueYesterday =
      yesterdayInvoices?.reduce((sum, inv) => sum + (parseFloat(inv.total) || 0), 0) || 0;
    const revenueDelta =
      revenueYesterday > 0
        ? (((revenueToday - revenueYesterday) / revenueYesterday) * 100).toFixed(1)
        : revenueToday > 0
          ? "100.0"
          : "0.0";

    const delayedParts = [
      "company_id = $1",
      "delayed = true",
      "status = ANY($2::text[])",
    ];
    const delayedParams = [companyId, ["in_progress", "waiting", "delayed"]];
    appendLocationFilter(delayedParts, delayedParams, locationId);
    const { data: allDelayedJobs, error: delayedError } = await query(
      `SELECT delay_time FROM jobs WHERE ${delayedParts.join(" AND ")}`,
      delayedParams
    );
    if (delayedError) throw delayedError;

    const delayedJobsCount = allDelayedJobs?.length || 0;
    const totalDelayMinutes =
      allDelayedJobs?.reduce((sum, j) => sum + (j.delay_time || 0), 0) || 0;

    const completedJobsWithTime =
      last7DaysJobs?.filter(
        (j) => j.status === "completed" && j.ideal_minutes && j.created_at && j.updated_at
      ) || [];

    const onTimeJobs = completedJobsWithTime.filter((j) => {
      const actualMinutes =
        (new Date(j.updated_at) - new Date(j.created_at)) / (1000 * 60);
      return actualMinutes <= j.ideal_minutes;
    }).length;

    const onTimeRate =
      completedJobsWithTime.length > 0
        ? ((onTimeJobs / completedJobsWithTime.length) * 100).toFixed(1)
        : 0;

    const onTimeRateDelta = 0;

    const reviewParts = ["company_id = $1"];
    const reviewParams = [companyId];
    if (locationId) {
      reviewParams.push(locationId);
      reviewParts.push(`location_id = $${reviewParams.length}`);
    }
    const { data: reviews, error: reviewsError } = await query(
      `SELECT stars FROM reviews
       WHERE ${reviewParts.join(" AND ")}
       ORDER BY created_at DESC
       LIMIT 50`,
      reviewParams
    );

    const avgRating =
      reviews && reviews.length > 0
        ? reviews.reduce((sum, r) => sum + (r.stars || 0), 0) / reviews.length
        : 0;

    const storeRating = avgRating > 0 ? parseFloat(avgRating.toFixed(1)) : "N/A";
    const ratingDelta = 0;

    res.json({
      success: true,
      analytics: {
        totalJobsToday,
        jobsDelta: parseFloat(jobsDelta),
        jobsInProgress: activeCountRow?.count || 0,
        jobsCompletedToday,
        completedDelta: parseFloat(completedDelta),
        revenueToday,
        revenueDelta: parseFloat(revenueDelta),
        delayedJobsCount,
        totalDelayMinutes,
        onTimeRate: parseFloat(onTimeRate),
        onTimeRateDelta: parseFloat(onTimeRateDelta),
        storeRating,
        ratingDelta,
      },
    });
  } catch (err) {
    console.error("Error in getStorePulseAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch store pulse analytics",
      error: err.message,
    });
  }
};

exports.getPerformanceInsights = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { days = 30 } = req.query;

    const scope = await resolveReportsLocationFilter(req, res);
    if (!scope) return;
    const { locationId } = scope;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days, 10));

    const { data: services, error: servicesError } = await query(
      `SELECT id, name FROM services WHERE company_id = $1`,
      [companyId]
    );
    if (servicesError) console.warn("Could not fetch services:", servicesError);

    const serviceMap = {};
    (services || []).forEach((service) => {
      serviceMap[service.id] = service.name;
    });

    const jobParts = ["company_id = $1", "created_at >= $2"];
    const jobParams = [companyId, startDate.toISOString()];
    appendLocationFilter(jobParts, jobParams, locationId);
    const { data: jobs, error: jobsError } = await query(
      `SELECT * FROM jobs WHERE ${jobParts.join(" AND ")} ORDER BY created_at ASC`,
      jobParams
    );
    if (jobsError) throw jobsError;

    const invParts = ["company_id = $1", "created_at >= $2"];
    const invParams = [companyId, startDate.toISOString()];
    appendLocationFilter(invParts, invParams, locationId);
    const { data: invoices, error: invoicesError } = await query(
      `SELECT *, job_id, total FROM invoices WHERE ${invParts.join(" AND ")}`,
      invParams
    );
    if (invoicesError) throw invoicesError;

    const weeklyTrend = {};
    (jobs || []).forEach((job) => {
      const date = new Date(job.created_at).toISOString().split("T")[0];
      if (!weeklyTrend[date]) {
        weeklyTrend[date] = { date, completed: 0, delayed: 0, reimage: 0, total: 0 };
      }
      weeklyTrend[date].total += 1;
      if (job.status === "completed") weeklyTrend[date].completed += 1;
      if (job.delayed) weeklyTrend[date].delayed += 1;
      if (job.is_reimage) weeklyTrend[date].reimage += 1;
    });

    const jobCompletionTrend = Object.values(weeklyTrend).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    const serviceTypeStats = {};
    (jobs || []).forEach((job) => {
      let serviceNames = [];

      if (job.services && Array.isArray(job.services)) {
        job.services.forEach((serviceId) => {
          if (typeof serviceId === "object" && serviceId.name) {
            serviceNames.push(serviceId.name);
          } else if (typeof serviceId === "string" || typeof serviceId === "number") {
            const serviceName = serviceMap[serviceId];
            if (serviceName) serviceNames.push(serviceName);
          }
        });
      }

      if (serviceNames.length === 0 && job.stages && Array.isArray(job.stages)) {
        job.stages.forEach((stage) => {
          if (stage.service_name) {
            serviceNames.push(stage.service_name);
          } else if (stage.service_id && serviceMap[stage.service_id]) {
            serviceNames.push(serviceMap[stage.service_id]);
          }
        });
      }

      if (serviceNames.length > 0) {
        const uniqueServices = [...new Set(serviceNames)];
        uniqueServices.forEach((serviceName) => {
          if (!serviceTypeStats[serviceName]) {
            serviceTypeStats[serviceName] = { count: 0, totalTime: 0 };
          }
          serviceTypeStats[serviceName].count += 1;

          if (job.status === "completed" && job.created_at && job.updated_at) {
            const completionTime =
              (new Date(job.updated_at) - new Date(job.created_at)) / (1000 * 60);
            serviceTypeStats[serviceName].totalTime += completionTime;
          }
        });
      }
    });

    const serviceTypeAnalysis = Object.entries(serviceTypeStats)
      .map(([name, stats]) => ({
        name,
        count: stats.count,
        avgTime: stats.count > 0 ? Math.round(stats.totalTime / stats.count) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const revenueByService = {};
    (invoices || []).forEach((invoice) => {
      const job = (jobs || []).find((j) => j.id === invoice.job_id);
      if (job) {
        let serviceNames = [];

        if (job.services && Array.isArray(job.services)) {
          job.services.forEach((serviceId) => {
            if (typeof serviceId === "object" && serviceId.name) {
              serviceNames.push(serviceId.name);
            } else if (typeof serviceId === "string" || typeof serviceId === "number") {
              const serviceName = serviceMap[serviceId];
              if (serviceName) serviceNames.push(serviceName);
            }
          });
        }

        if (serviceNames.length === 0 && job.stages && Array.isArray(job.stages)) {
          job.stages.forEach((stage) => {
            if (stage.service_name) {
              serviceNames.push(stage.service_name);
            } else if (stage.service_id && serviceMap[stage.service_id]) {
              serviceNames.push(serviceMap[stage.service_id]);
            }
          });
        }

        if (serviceNames.length > 0) {
          const uniqueServices = [...new Set(serviceNames)];
          const revenuePerService = parseFloat(invoice.total) / uniqueServices.length;
          uniqueServices.forEach((serviceName) => {
            revenueByService[serviceName] =
              (revenueByService[serviceName] || 0) + revenuePerService;
          });
        }
      }
    });

    const revenueBreakdown = Object.entries(revenueByService)
      .map(([name, value]) => ({
        name,
        value: Math.round(value),
      }))
      .sort((a, b) => b.value - a.value);

    const top3Services = serviceTypeAnalysis.slice(0, 3);

    res.json({
      success: true,
      insights: {
        jobCompletionTrend,
        serviceTypeAnalysis,
        revenueBreakdown,
        top3Services,
      },
    });
  } catch (err) {
    console.error("Error in getPerformanceInsights:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch performance insights",
      error: err.message,
    });
  }
};

exports.getOperationalHealth = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { days = 30 } = req.query;

    const scope = await resolveReportsLocationFilter(req, res);
    if (!scope) return;
    const { locationId } = scope;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days, 10));

    const { data: services, error: servicesError } = await query(
      `SELECT id, name FROM services WHERE company_id = $1`,
      [companyId]
    );
    if (servicesError) console.warn("Could not fetch services:", servicesError);

    const serviceMap = {};
    (services || []).forEach((service) => {
      serviceMap[service.id] = service.name;
    });

    const jobParts = ["company_id = $1", "created_at >= $2"];
    const jobParams = [companyId, startDate.toISOString()];
    appendLocationFilter(jobParts, jobParams, locationId);
    const { data: jobs, error: jobsError } = await query(
      `SELECT * FROM jobs WHERE ${jobParts.join(" AND ")}`,
      jobParams
    );
    if (jobsError) throw jobsError;

    const locParts = ["company_id = $1"];
    const locParams = [companyId];
    if (locationId) {
      locParams.push(locationId);
      locParts.push(`id = $${locParams.length}`);
    }
    const { data: locations, error: locationsError } = await query(
      `SELECT id, name FROM locations WHERE ${locParts.join(" AND ")}`,
      locParams
    );
    if (locationsError) throw locationsError;

    const custParts = ["company_id = $1"];
    const custParams = [companyId];
    appendLocationFilter(custParts, custParams, locationId);
    const { data: customers, error: customersError } = await query(
      `SELECT id, created_at FROM customers WHERE ${custParts.join(" AND ")}`,
      custParams
    );
    if (customersError) throw customersError;

    const delayedJobsData =
      (jobs || []).filter((j) => j.delayed === true && j.delay_time > 0) || [];

    const delayCauses = {};
    delayedJobsData.forEach((job) => {
      const reason = job.delay_reason || job.delay_cause || "Parts Delay";
      delayCauses[reason] = (delayCauses[reason] || 0) + (job.delay_time || 0);
    });

    const delayCausesDistribution = Object.entries(delayCauses)
      .map(([reason, minutes]) => ({
        reason,
        minutes: Math.round(minutes),
      }))
      .sort((a, b) => b.minutes - a.minutes);

    const serviceLoadByLocation = {};
    (locations || []).forEach((loc) => {
      serviceLoadByLocation[loc.id] = {
        location: loc.name || "Unknown Location",
        jobs: 0,
        completed: 0,
        delayed: 0,
        services: {},
      };
    });

    (jobs || []).forEach((job) => {
      const locId = job.location_id;
      const locationName =
        (locations || []).find((l) => l.id === locId)?.name || "Unknown Location";

      if (!serviceLoadByLocation[locId]) {
        serviceLoadByLocation[locId] = {
          location: locationName,
          jobs: 0,
          completed: 0,
          delayed: 0,
          services: {},
        };
      }

      serviceLoadByLocation[locId].jobs += 1;
      if (job.status === "completed") serviceLoadByLocation[locId].completed += 1;
      if (job.delayed) serviceLoadByLocation[locId].delayed += 1;

      let serviceNames = [];
      if (job.services && Array.isArray(job.services)) {
        job.services.forEach((serviceId) => {
          if (typeof serviceId === "object" && serviceId.name) {
            serviceNames.push(serviceId.name);
          } else if (typeof serviceId === "string" || typeof serviceId === "number") {
            const serviceName = serviceMap[serviceId];
            if (serviceName) serviceNames.push(serviceName);
          }
        });
      }

      if (serviceNames.length === 0 && job.stages && Array.isArray(job.stages)) {
        job.stages.forEach((stage) => {
          if (stage.service_name) {
            serviceNames.push(stage.service_name);
          } else if (stage.service_id && serviceMap[stage.service_id]) {
            serviceNames.push(serviceMap[stage.service_id]);
          }
        });
      }

      if (serviceNames.length > 0) {
        const uniqueServices = [...new Set(serviceNames)];
        uniqueServices.forEach((serviceName) => {
          serviceLoadByLocation[locId].services[serviceName] =
            (serviceLoadByLocation[locId].services[serviceName] || 0) + 1;
        });
      }
    });

    const serviceLoad = Object.values(serviceLoadByLocation).filter((sl) => sl.jobs > 0);

    const staffParts = ["company_id = $1"];
    const staffParams = [companyId];
    if (locationId) {
      staffParams.push(locationId);
      staffParts.push(`location_id = $${staffParams.length}`);
    }
    const { data: staffData, error: staffError } = await query(
      `SELECT id, first_name, last_name FROM staff WHERE ${staffParts.join(" AND ")}`,
      staffParams
    );
    if (staffError) console.warn("Could not fetch staff:", staffError);

    const staffMap = {};
    (staffData || []).forEach((s) => {
      staffMap[s.id] = `${s.first_name} ${s.last_name}`;
    });

    const reimageJobs = (jobs || []).filter((j) => j.is_reimage) || [];
    const reimageTracker = reimageJobs.map((job) => {
      const assignedNames = (job.assigned_staff_ids || []).map(
        (id) => staffMap[id] || `Staff #${id}`
      );
      return {
        jobId: job.id,
        jobCode: job.job_code,
        parentJobId: job.parent_job_id,
        assignedStaff: assignedNames,
        createdAt: job.created_at,
        status: job.status,
      };
    });

    const allJobParts = ["company_id = $1", "customer_id IS NOT NULL"];
    const allJobParams = [companyId];
    appendLocationFilter(allJobParts, allJobParams, locationId);
    const { data: allJobsForFirstJob } = await query(
      `SELECT customer_id, created_at FROM jobs WHERE ${allJobParts.join(" AND ")}`,
      allJobParams
    );

    const firstJobByCustomer = {};
    (allJobsForFirstJob || []).forEach((j) => {
      const cid = j.customer_id;
      const created = j.created_at;
      if (!cid) return;
      if (
        !firstJobByCustomer[cid] ||
        new Date(created) < new Date(firstJobByCustomer[cid])
      ) {
        firstJobByCustomer[cid] = created;
      }
    });

    const newCustomerIds = new Set();
    const returningCustomerIds = new Set();
    const periodStart = startDate.getTime();

    (jobs || []).forEach((job) => {
      if (!job.customer_id) return;
      const firstJobAt = firstJobByCustomer[job.customer_id];
      if (!firstJobAt) return;
      const firstInPeriod = new Date(firstJobAt).getTime() >= periodStart;
      if (firstInPeriod) {
        newCustomerIds.add(job.customer_id);
      } else {
        returningCustomerIds.add(job.customer_id);
      }
    });

    const totalUniqueCustomers = newCustomerIds.size + returningCustomerIds.size;
    const newCount = newCustomerIds.size;
    const returningCount = returningCustomerIds.size;

    const customerSegmentation =
      totalUniqueCustomers === 0
        ? { returning: 0, new: 0 }
        : {
            returning: Math.round((returningCount / totalUniqueCustomers) * 100),
            new: Math.round((newCount / totalUniqueCustomers) * 100),
          };

    const reviewTrendParts = ["company_id = $1", "review_date >= $2"];
    const reviewTrendParams = [companyId, startDate.toISOString().split("T")[0]];
    if (locationId) {
      reviewTrendParams.push(locationId);
      reviewTrendParts.push(`location_id = $${reviewTrendParams.length}`);
    }
    const { data: reviewsData } = await query(
      `SELECT review_date, stars FROM reviews
       WHERE ${reviewTrendParts.join(" AND ")}
       ORDER BY review_date ASC`,
      reviewTrendParams
    );

    const reviewsByDate = {};
    (reviewsData || []).forEach((review) => {
      const date = review.review_date;
      if (!reviewsByDate[date]) {
        reviewsByDate[date] = { total: 0, count: 0 };
      }
      reviewsByDate[date].total += review.stars || 0;
      reviewsByDate[date].count += 1;
    });

    const daysCount = parseInt(days, 10);
    const reviewTrend = Array.from({ length: daysCount }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (daysCount - 1 - i));
      const dateStr = date.toISOString().split("T")[0];
      const dayData = reviewsByDate[dateStr];

      return {
        date: dateStr,
        rating: dayData ? parseFloat((dayData.total / dayData.count).toFixed(2)) : 0,
      };
    });

    res.json({
      success: true,
      health: {
        delayCausesDistribution,
        serviceLoad,
        reimageTracker,
        customerSegmentation,
        reviewTrend,
      },
    });
  } catch (err) {
    console.error("Error in getOperationalHealth:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch operational health metrics",
      error: err.message,
    });
  }
};

exports.getAllReports = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { type, status } = req.query;

    const parts = ["r.company_id = $1"];
    const params = [companyId];

    if (type) {
      params.push(type);
      parts.push(`r.report_type = $${params.length}`);
    }
    if (status) {
      params.push(status);
      parts.push(`r.status = $${params.length}`);
    }

    const { data, error } = await query(
      `SELECT r.*, ${REPORT_USER_EMBED}
       FROM reports r
       LEFT JOIN users u ON u.id = r.generated_by
       WHERE ${parts.join(" AND ")}
       ORDER BY r.created_at DESC`,
      params
    );

    if (error) throw error;

    res.json({
      success: true,
      count: (data || []).length,
      reports: data || [],
    });
  } catch (err) {
    console.error("Error in getAllReports:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch reports",
      error: err.message,
    });
  }
};

exports.getReportById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT r.*, ${REPORT_USER_EMBED}
       FROM reports r
       LEFT JOIN users u ON u.id = r.generated_by
       WHERE r.id = $1 AND r.company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Report not found",
      });
    }

    res.json({
      success: true,
      report: data,
    });
  } catch (err) {
    console.error("Error in getReportById:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch report",
      error: err.message,
    });
  }
};

exports.generateSalesReport = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    let { start_date, end_date, location_id } = req.body;

    if (req.user.isScopedToLocation && req.user.locationId) {
      location_id = req.user.locationId;
    }

    const parts = ["i.company_id = $1", "i.created_at >= $2", "i.created_at <= $3"];
    const params = [companyId, start_date, end_date];
    if (location_id) {
      params.push(location_id);
      parts.push(`i.location_id = $${params.length}`);
    }

    const { data: invoices, error } = await query(
      `SELECT i.*,
        json_build_object('name', c.name, 'phone', c.phone) AS customers,
        json_build_object('name', l.name) AS locations
       FROM invoices i
       LEFT JOIN customers c ON c.id = i.customer_id
       LEFT JOIN locations l ON l.id = i.location_id
       WHERE ${parts.join(" AND ")}`,
      params
    );

    if (error) throw error;

    const reportData = {
      total_invoices: (invoices || []).length,
      total_revenue: (invoices || []).reduce(
        (sum, inv) => sum + parseFloat(inv.total_amount || 0),
        0
      ),
      total_paid: (invoices || []).reduce(
        (sum, inv) => sum + parseFloat(inv.paid_amount || 0),
        0
      ),
      total_pending: (invoices || []).reduce(
        (sum, inv) =>
          sum +
          (parseFloat(inv.total_amount || 0) - parseFloat(inv.paid_amount || 0)),
        0
      ),
      by_status: {
        draft: (invoices || []).filter((inv) => inv.status === "draft").length,
        sent: (invoices || []).filter((inv) => inv.status === "sent").length,
        paid: (invoices || []).filter((inv) => inv.status === "paid").length,
        overdue: (invoices || []).filter((inv) => inv.status === "overdue").length,
      },
      period: { start_date, end_date },
    };

    const { data: report, error: saveError } = await insert("reports", {
      company_id: companyId,
      report_type: "sales",
      title: `Sales Report: ${start_date} to ${end_date}`,
      report_data: reportData,
      generated_by: userId,
      status: "completed",
    });

    if (saveError) throw saveError;

    res.json({
      success: true,
      message: "Sales report generated successfully",
      report,
    });
  } catch (err) {
    console.error("Error in generateSalesReport:", err);
    res.status(500).json({
      success: false,
      message: "Failed to generate sales report",
      error: err.message,
    });
  }
};

exports.generateJobsReport = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    let { start_date, end_date, location_id } = req.body;

    if (req.user.isScopedToLocation && req.user.locationId) {
      location_id = req.user.locationId;
    }

    const parts = ["j.company_id = $1", "j.created_at >= $2", "j.created_at <= $3"];
    const params = [companyId, start_date, end_date];
    if (location_id) {
      params.push(location_id);
      parts.push(`j.location_id = $${params.length}`);
    }

    const { data: jobs, error } = await query(
      `SELECT j.*,
        json_build_object('name', c.name, 'phone', c.phone) AS customers,
        json_build_object('name', l.name) AS locations
       FROM jobs j
       LEFT JOIN customers c ON c.id = j.customer_id
       LEFT JOIN locations l ON l.id = j.location_id
       WHERE ${parts.join(" AND ")}`,
      params
    );

    if (error) throw error;

    const reportData = {
      total_jobs: (jobs || []).length,
      by_status: {
        waiting: (jobs || []).filter((job) => job.status === "waiting").length,
        in_progress: (jobs || []).filter((job) => job.status === "in_progress").length,
        completed: (jobs || []).filter((job) => job.status === "completed").length,
        cancelled: (jobs || []).filter((job) => job.status === "cancelled").length,
        paused: (jobs || []).filter((job) => job.status === "paused").length,
        delayed: (jobs || []).filter((job) => job.status === "delayed").length,
      },
      completion_rate:
        (jobs || []).length > 0
          ? (
              ((jobs || []).filter((job) => job.status === "completed").length /
                (jobs || []).length) *
              100
            ).toFixed(2)
          : 0,
      average_completion_time: 0,
      period: { start_date, end_date },
    };

    const { data: report, error: saveError } = await insert("reports", {
      company_id: companyId,
      report_type: "jobs",
      title: `Jobs Report: ${start_date} to ${end_date}`,
      report_data: reportData,
      generated_by: userId,
      status: "completed",
    });

    if (saveError) throw saveError;

    res.json({
      success: true,
      message: "Jobs report generated successfully",
      report,
    });
  } catch (err) {
    console.error("Error in generateJobsReport:", err);
    res.status(500).json({
      success: false,
      message: "Failed to generate jobs report",
      error: err.message,
    });
  }
};

exports.generateStaffPerformanceReport = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    let { start_date, end_date, location_id } = req.body;

    if (req.user.isScopedToLocation && req.user.locationId) {
      location_id = req.user.locationId;
    }

    const attParts = ["a.company_id = $1", "a.date >= $2", "a.date <= $3"];
    const attParams = [companyId, start_date, end_date];
    if (location_id) {
      attParams.push(location_id);
      attParts.push(`a.location_id = $${attParams.length}`);
    }

    const { data: attendance, error: attError } = await query(
      `SELECT a.*,
        json_build_object(
          'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'role', s.role
        ) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.staff_id
       WHERE ${attParts.join(" AND ")}`,
      attParams
    );
    if (attError) throw attError;

    const perfParts = ["e.company_id = $1", "e.created_at >= $2", "e.created_at <= $3"];
    const perfParams = [companyId, start_date, end_date];
    if (location_id) {
      perfParams.push(location_id);
      perfParts.push(`e.location_id = $${perfParams.length}`);
    }

    const { data: performance, error: perfError } = await query(
      `SELECT e.*,
        json_build_object(
          'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'role', s.role
        ) AS staff
       FROM employee_performance e
       LEFT JOIN staff s ON s.id = e.staff_id
       WHERE ${perfParts.join(" AND ")}`,
      perfParams
    );
    if (perfError) throw perfError;

    const reportData = {
      total_staff_tracked: new Set((attendance || []).map((a) => a.staff_id)).size,
      total_attendance_records: (attendance || []).length,
      attendance_rate:
        (attendance || []).length > 0
          ? (
              ((attendance || []).filter((a) => a.status === "present").length /
                (attendance || []).length) *
              100
            ).toFixed(2)
          : 0,
      performance_metrics: {
        total_evaluations: (performance || []).length,
        average_rating:
          (performance || []).length > 0
            ? (
                (performance || []).reduce((sum, p) => sum + (p.rating || 0), 0) /
                (performance || []).length
              ).toFixed(2)
            : 0,
      },
      period: { start_date, end_date },
    };

    const { data: report, error: saveError } = await insert("reports", {
      company_id: companyId,
      report_type: "staff_performance",
      title: `Staff Performance Report: ${start_date} to ${end_date}`,
      report_data: reportData,
      generated_by: userId,
      status: "completed",
    });

    if (saveError) throw saveError;

    res.json({
      success: true,
      message: "Staff performance report generated successfully",
      report,
    });
  } catch (err) {
    console.error("Error in generateStaffPerformanceReport:", err);
    res.status(500).json({
      success: false,
      message: "Failed to generate staff performance report",
      error: err.message,
    });
  }
};

exports.deleteReport = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { error } = await remove("reports", "id = $1 AND company_id = $2", [id, companyId]);

    if (error) throw error;

    res.json({
      success: true,
      message: "Report deleted successfully",
    });
  } catch (err) {
    console.error("Error in deleteReport:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete report",
      error: err.message,
    });
  }
};
