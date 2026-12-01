const { query, queryOne } = require("../../utils/pg");

function tier3ReportsLocationId(req) {
  return req.user?.locationId ?? req.user?.location_id ?? null;
}

function locParams(locationId, params, alias = "") {
  if (!locationId) return "";
  params.push(locationId);
  const col = alias ? `${alias}.location_id` : "location_id";
  return ` AND ${col} = $${params.length}`;
}

exports.getReports = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { report_type, start_date, end_date } = req.query;

    const startDate = start_date || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const endDate = end_date || new Date().toISOString();

    let reportData = {};

    switch (report_type) {
      case "jobs": {
        const p = [companyId, startDate, endDate];
        const { data: jobs, error: jobsError } = await query(
          `SELECT j.*,
            json_build_object('id', c.id, 'name', c.name, 'phone', c.phone) AS customers,
            json_build_object('id', v.id, 'make', v.make, 'model', v.model, 'license_plate', v.license_plate) AS vehicles,
            json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name) AS staff
           FROM jobs j
           LEFT JOIN customers c ON c.id = j.customer_id
           LEFT JOIN vehicles v ON v.id = j.vehicle_id
           LEFT JOIN staff s ON s.id = j.staff_id
           WHERE j.company_id = $1 AND j.created_at >= $2 AND j.created_at <= $3${locParams(locationId, p, "j")}`,
          p
        );
        if (jobsError) throw jobsError;
        reportData = { jobs: jobs || [] };
        break;
      }
      case "customers": {
        const p = [companyId, startDate, endDate, locationId];
        const { data: customers, error: customersError } = await query(
          `SELECT c.*,
            COALESCE((SELECT json_agg(json_build_object('id', v.id, 'make', v.make, 'model', v.model, 'license_plate', v.license_plate)) FROM vehicles v WHERE v.customer_id = c.id), '[]'::json) AS vehicles,
            COALESCE((SELECT json_agg(json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status, 'location_id', j.location_id)) FROM jobs j WHERE j.customer_id = c.id AND j.location_id = $4), '[]'::json) AS jobs
           FROM customers c
           WHERE c.company_id = $1 AND c.created_at >= $2 AND c.created_at <= $3`,
          p
        );
        if (customersError) throw customersError;
        reportData = { customers: (customers || []).filter((c) => (c.jobs || []).length > 0) };
        break;
      }
      case "attendance": {
        const p = [companyId, startDate, endDate];
        const { data: attendance, error: attendanceError } = await query(
          `SELECT a.*,
            json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'role', s.role) AS staff
           FROM attendance a
           LEFT JOIN staff s ON s.id = a.employee_id
           WHERE a.company_id = $1 AND a.date >= $2 AND a.date <= $3${locParams(locationId, p, "a")}`,
          p
        );
        if (attendanceError) throw attendanceError;
        reportData = { attendance: attendance || [] };
        break;
      }
      case "revenue": {
        const p = [companyId, startDate, endDate];
        const { data: revenueJobs, error: revenueError } = await query(
          `SELECT total_amount, status, created_at FROM jobs
           WHERE company_id = $1 AND created_at >= $2 AND created_at <= $3${locParams(locationId, p)}`,
          p
        );
        if (revenueError) throw revenueError;
        reportData = {
          revenue: {
            total: (revenueJobs || []).reduce((sum, job) => sum + (parseFloat(job.total_amount) || 0), 0),
            by_status: {
              completed: (revenueJobs || []).filter((j) => j.status === "completed").reduce((sum, job) => sum + (parseFloat(job.total_amount) || 0), 0),
              pending: (revenueJobs || []).filter((j) => j.status === "pending").reduce((sum, job) => sum + (parseFloat(job.total_amount) || 0), 0),
            },
          },
        };
        break;
      }
      default:
        return res.status(400).json({ success: false, message: "Invalid report type" });
    }

    res.json({
      success: true,
      report_type,
      period: { start_date: startDate, end_date: endDate },
      data: reportData,
    });
  } catch (err) {
    console.error("Error in getReports:", err);
    res.status(500).json({ success: false, message: "Failed to generate report", error: err.message });
  }
};

exports.exportReport = async (req, res) => {
  try {
    return exports.getReports(req, res);
  } catch (err) {
    console.error("Error in exportReport:", err);
    res.status(500).json({ success: false, message: "Failed to export report", error: err.message });
  }
};

// 📌 Get Store Pulse Analytics (Real-time KPIs) - Tier 3
exports.getStorePulseAnalytics = async (req, res) => {
  try {
    const { companyId } = req.user;
    const locationId = tier3ReportsLocationId(req);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const last7Days = new Date(today);
    last7Days.setDate(last7Days.getDate() - 7);

    const todayIso = today.toISOString();
    const yesterdayIso = yesterday.toISOString();
    const last7Iso = last7Days.toISOString();

    const p1 = [companyId, todayIso];
    const { data: todayJobs, error: todayJobsError } = await query(
      `SELECT * FROM jobs WHERE company_id = $1 AND created_at >= $2${locParams(locationId, p1)}`,
      p1
    );
    if (todayJobsError) throw todayJobsError;

    const p2 = [companyId, yesterdayIso, todayIso];
    const { data: yesterdayJobs, error: yesterdayJobsError } = await query(
      `SELECT * FROM jobs WHERE company_id = $1 AND created_at >= $2 AND created_at < $3${locParams(locationId, p2)}`,
      p2
    );
    if (yesterdayJobsError) throw yesterdayJobsError;

    const p3 = [companyId];
    const { data: inProgressRow, error: activeJobsError } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM jobs WHERE company_id = $1 AND status IN ('in_progress', 'waiting')${locParams(locationId, p3)}`,
      p3
    );
    if (activeJobsError) throw activeJobsError;

    const p4 = [companyId, todayIso];
    const { data: completedTodayRow, error: completedTodayError } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM jobs WHERE company_id = $1 AND status = 'completed' AND updated_at >= $2${locParams(locationId, p4)}`,
      p4
    );
    if (completedTodayError) throw completedTodayError;

    const p5 = [companyId, yesterdayIso, todayIso];
    const { data: completedYesterdayRow, error: completedYesterdayError } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM jobs WHERE company_id = $1 AND status = 'completed' AND updated_at >= $2 AND updated_at < $3${locParams(locationId, p5)}`,
      p5
    );
    if (completedYesterdayError) throw completedYesterdayError;

    const p6 = [companyId, last7Iso];
    const { data: last7DaysJobs, error: last7DaysJobsError } = await query(
      `SELECT * FROM jobs WHERE company_id = $1 AND created_at >= $2${locParams(locationId, p6)}`,
      p6
    );
    if (last7DaysJobsError) throw last7DaysJobsError;

    const p7 = [companyId, todayIso];
    const { data: todayInvoices, error: todayInvoicesError } = await query(
      `SELECT total FROM invoices WHERE company_id = $1 AND created_at >= $2${locParams(locationId, p7)}`,
      p7
    );
    if (todayInvoicesError) throw todayInvoicesError;

    const p8 = [companyId, yesterdayIso, todayIso];
    const { data: yesterdayInvoices, error: yesterdayInvoicesError } = await query(
      `SELECT total FROM invoices WHERE company_id = $1 AND created_at >= $2 AND created_at < $3${locParams(locationId, p8)}`,
      p8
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
        ? (((jobsCompletedToday - jobsCompletedYesterday) / jobsCompletedYesterday) * 100).toFixed(1)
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

    const p9 = [companyId];
    const { data: allDelayedJobs, error: delayedError } = await query(
      `SELECT delay_time FROM jobs WHERE company_id = $1 AND delayed = true AND status IN ('in_progress', 'waiting', 'delayed')${locParams(locationId, p9)}`,
      p9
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
      const actualMinutes = (new Date(j.updated_at) - new Date(j.created_at)) / (1000 * 60);
      return actualMinutes <= j.ideal_minutes;
    }).length;

    const onTimeRate =
      completedJobsWithTime.length > 0
        ? ((onTimeJobs / completedJobsWithTime.length) * 100).toFixed(1)
        : 0;

    const onTimeRateDelta = 0;

    const p10 = [companyId];
    const { data: reviews, error: reviewsError } = await query(
      `SELECT stars FROM reviews WHERE company_id = $1${locParams(locationId, p10)} ORDER BY created_at DESC LIMIT 50`,
      p10
    );
    if (reviewsError) throw reviewsError;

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
        jobsInProgress: inProgressRow?.count || 0,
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
    console.error("Error in getStorePulseAnalytics (Tier 2):", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch store pulse analytics",
      error: err.message,
    });
  }
};

// 📌 Get Performance Insights - Tier 2
exports.getPerformanceInsights = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { days = 30 } = req.query;

    const locationId = tier3ReportsLocationId(req);

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days));
    const startIso = startDate.toISOString();

    const p1 = [companyId, startIso];
    const { data: jobs, error: jobsError } = await query(
      `SELECT * FROM jobs WHERE company_id = $1 AND created_at >= $2${locParams(locationId, p1)} ORDER BY created_at ASC`,
      p1
    );
    if (jobsError) throw jobsError;

    const p2 = [companyId, startIso];
    const { data: invoices, error: invoicesError } = await query(
      `SELECT *, job_id FROM invoices WHERE company_id = $1 AND created_at >= $2${locParams(locationId, p2)}`,
      p2
    );
    if (invoicesError) throw invoicesError;

    const { data: allServices, error: servicesError } = await query(
      `SELECT id, name FROM services WHERE company_id = $1`,
      [companyId]
    );
    if (servicesError) throw servicesError;

    const serviceNameMap = {};
    allServices?.forEach((s) => {
      serviceNameMap[s.id] = s.name;
    });

    const weeklyTrend = {};
    jobs?.forEach((job) => {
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
    jobs?.forEach((job) => {
      if (job.services && Array.isArray(job.services)) {
        job.services.forEach((service) => {
          let serviceType = "Unknown";
          if (typeof service === "string") {
            serviceType = serviceNameMap[service] || "Unknown";
          } else {
            serviceType =
              service.name ||
              service.service_name ||
              serviceNameMap[service.id || service.service_id] ||
              "Unknown";
          }

          if (!serviceTypeStats[serviceType]) {
            serviceTypeStats[serviceType] = { count: 0, totalTime: 0 };
          }
          serviceTypeStats[serviceType].count += 1;

          if (job.status === "completed" && job.created_at && job.updated_at) {
            const completionTime =
              (new Date(job.updated_at) - new Date(job.created_at)) / (1000 * 60);
            serviceTypeStats[serviceType].totalTime += completionTime;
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
    invoices?.forEach((invoice) => {
      const job = jobs?.find((j) => j.id === invoice.job_id);
      if (job && job.services && Array.isArray(job.services)) {
        job.services.forEach((service) => {
          let serviceType = "Unknown";
          if (typeof service === "string") {
            serviceType = serviceNameMap[service] || "Unknown";
          } else {
            serviceType =
              service.name ||
              service.service_name ||
              serviceNameMap[service.id || service.service_id] ||
              "Unknown";
          }

          const serviceRevenue = parseFloat(invoice.total) / job.services.length;
          revenueByService[serviceType] = (revenueByService[serviceType] || 0) + serviceRevenue;
        });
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
    console.error("Error in getPerformanceInsights (Tier 2):", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch performance insights",
      error: err.message,
    });
  }
};

// 📌 Get Operational Health Metrics - Tier 2
exports.getOperationalHealth = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { days = 30 } = req.query;

    const locationId = tier3ReportsLocationId(req);

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days));
    const startIso = startDate.toISOString();

    const p1 = [companyId, startIso];
    const { data: jobs, error: jobsError } = await query(
      `SELECT * FROM jobs WHERE company_id = $1 AND created_at >= $2${locParams(locationId, p1)}`,
      p1
    );
    if (jobsError) throw jobsError;

    const locParts = ["company_id = $1"];
    const locParams2 = [companyId];
    if (locationId) {
      locParams2.push(locationId);
      locParts.push(`id = $${locParams2.length}`);
    }
    const { data: locations, error: locationsError } = await query(
      `SELECT id, name FROM locations WHERE ${locParts.join(" AND ")}`,
      locParams2
    );
    if (locationsError) throw locationsError;

    const p3 = [companyId];
    const { data: customers, error: customersError } = await query(
      `SELECT id, created_at FROM customers WHERE company_id = $1${locParams(locationId, p3)}`,
      p3
    );
    if (customersError) throw customersError;

    const delayedJobsData = jobs?.filter((j) => j.delayed === true && j.delay_time > 0) || [];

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
    locations?.forEach((loc) => {
      serviceLoadByLocation[loc.name] = {
        location: loc.name,
        jobs: 0,
        services: {},
      };
    });

    jobs?.forEach((job) => {
      const locationName = locations?.find((l) => l.id === job.location_id)?.name || "Unknown";
      if (serviceLoadByLocation[locationName]) {
        serviceLoadByLocation[locationName].jobs += 1;

        if (job.services && Array.isArray(job.services)) {
          job.services.forEach((service) => {
            const serviceType = service.name || service.service_name || "Unknown";
            serviceLoadByLocation[locationName].services[serviceType] =
              (serviceLoadByLocation[locationName].services[serviceType] || 0) + 1;
          });
        }
      }
    });

    const serviceLoad = Object.values(serviceLoadByLocation);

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
    staffData?.forEach((s) => {
      staffMap[s.id] = `${s.first_name} ${s.last_name}`;
    });

    const reimageJobs = jobs?.filter((j) => j.is_reimage) || [];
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

    const p4 = [companyId];
    const { data: allJobsForFirstJob } = await query(
      `SELECT customer_id, created_at FROM jobs WHERE company_id = $1 AND customer_id IS NOT NULL${locParams(locationId, p4)}`,
      p4
    );

    const firstJobByCustomer = {};
    allJobsForFirstJob?.forEach((j) => {
      const cid = j.customer_id;
      const created = j.created_at;
      if (!cid) return;
      if (!firstJobByCustomer[cid] || new Date(created) < new Date(firstJobByCustomer[cid])) {
        firstJobByCustomer[cid] = created;
      }
    });

    const newCustomerIds = new Set();
    const returningCustomerIds = new Set();
    const periodStart = startDate.getTime();

    jobs?.forEach((job) => {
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

    const p5 = [companyId, startIso.split("T")[0]];
    const { data: reviewsData, error: reviewsTrendError } = await query(
      `SELECT review_date, stars FROM reviews WHERE company_id = $1 AND review_date >= $2${locParams(locationId, p5)} ORDER BY review_date ASC`,
      p5
    );
    if (reviewsTrendError) throw reviewsTrendError;

    const reviewsByDate = {};
    reviewsData?.forEach((review) => {
      const date = review.review_date;
      if (!reviewsByDate[date]) {
        reviewsByDate[date] = { total: 0, count: 0 };
      }
      reviewsByDate[date].total += review.stars || 0;
      reviewsByDate[date].count += 1;
    });

    const daysCount = parseInt(days);
    const reviewTrend = Array.from({ length: daysCount }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - ((daysCount - 1) - i));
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
    console.error("Error in getOperationalHealth (Tier 2):", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch operational health metrics",
      error: err.message,
    });
  }
};
