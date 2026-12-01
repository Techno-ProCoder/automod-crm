import React, { useMemo } from 'react';
import Plotly from 'plotly.js-dist-min';
import createPlotlyComponent from 'react-plotly.js/factory';
import {
  BarChart3,
  Activity,
  DollarSign,
  Briefcase,
  Users,
  Star,
  Layers,
} from 'lucide-react';
import { useCompanyLocale } from '../../contexts/CompanyLocaleContext';

const Plot = createPlotlyComponent(Plotly);

/** Fixed heights for charts that don’t fill flex space */
const H = {
  pie: 176,
  services: 268,
  location: 232,
  reviews: 232,
};

const CHART_PALETTE = ['#FF7A00', '#10B981', '#3B82F6', '#8A8A8A', '#F59E0B', '#A855F7', '#EC4899', '#14B8A6'];

const COLORS = {
  title: '#1A1A1A',
  body: '#4B4B4B',
  border: '#E5E5E5',
  graph1: '#FF7A00',
  success: '#10B981',
  danger: '#EF4444',
  warning: '#F59E0B',
  info: '#3B82F6',
};

const plotConfig = {
  displayModeBar: true,
  displaylogo: false,
  responsive: true,
  modeBarButtonsToRemove: ['lasso2d', 'select2d'],
};

function baseLayout(overrides = {}) {
  return {
    autosize: true,
    paper_bgcolor: '#FFFFFF',
    plot_bgcolor: '#FAFAFA',
    font: { family: 'Inter, system-ui, sans-serif', size: 10, color: COLORS.body },
    hoverlabel: {
      bgcolor: '#FFFFFF',
      bordercolor: COLORS.border,
      font: { family: 'Inter, system-ui, sans-serif', size: 11, color: COLORS.title },
    },
    margin: { t: 8, r: 12, b: 36, l: 44 },
    ...overrides,
  };
}

const ChartEmptyState = ({ message = 'No data available', icon: Icon = BarChart3 }) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100%',
      minHeight: '100%',
      boxSizing: 'border-box',
      color: COLORS.body,
      fontSize: '0.8125rem',
      gap: '0.5rem',
      padding: '1rem',
      textAlign: 'center',
      background: 'linear-gradient(180deg, #FAFAFA 0%, #FFFFFF 100%)',
      borderRadius: '8px',
      border: `1px dashed ${COLORS.border}`,
    }}
  >
    <Icon size={28} strokeWidth={1.25} style={{ opacity: 0.45 }} />
    <span>{message}</span>
  </div>
);

const card = {
  background: '#FFFFFF',
  borderRadius: '12px',
  border: `1px solid ${COLORS.border}`,
  boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  padding: '0.85rem 1rem',
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
};

const titleSm = {
  fontSize: '0.75rem',
  fontWeight: 700,
  color: COLORS.title,
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
  margin: '0 0 0.5rem 0',
};

const subtitle = {
  margin: '0 0 0.25rem',
  fontSize: '0.72rem',
  color: COLORS.body,
  lineHeight: 1.35,
};

function buildServiceColorMap(names) {
  const unique = [...new Set(names.filter(Boolean))].sort();
  const map = {};
  unique.forEach((n, i) => {
    map[n] = CHART_PALETTE[i % CHART_PALETTE.length];
  });
  return map;
}

function truncateLabel(s, max = 16) {
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function mergeServiceRows(performanceInsights) {
  const analysis = performanceInsights?.serviceTypeAnalysis || [];
  const revenueRows = performanceInsights?.revenueBreakdown || [];
  const revByName = Object.fromEntries(revenueRows.map((r) => [r.name, Number(r.value) || 0]));
  const names = new Set([
    ...analysis.map((s) => s.name),
    ...revenueRows.map((r) => r.name),
  ]);
  return [...names]
    .filter(Boolean)
    .map((name) => {
      const a = analysis.find((s) => s.name === name) || {};
      return {
        name,
        displayName: truncateLabel(name, 20),
        jobs: Number(a.count) || 0,
        avgTime: Number(a.avgTime) || 0,
        revenue: revByName[name] || 0,
      };
    })
    .sort((x, y) => y.revenue + y.jobs - (x.revenue + x.jobs))
    .slice(0, 10);
}

/** Plot fills a flex parent (use with flex:1 minHeight:0 chain). */
function PlotFill({ children }) {
  return (
    <div
      style={{
        flex: 1,
        minHeight: 200,
        width: '100%',
        position: 'relative',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
        }}
      >
        {children}
      </div>
    </div>
  );
}

function PlotHostFixed({ children, height }) {
  return (
    <div
      style={{
        width: '100%',
        height,
        minHeight: height,
        position: 'relative',
      }}
    >
      {children}
    </div>
  );
}

export default function ReportsAnalyticsGrid({ performanceInsights, operationalHealth, timeRange }) {
  const { formatMoney, getCurrSym } = useCompanyLocale();

  const mergedServices = useMemo(
    () => mergeServiceRows(performanceInsights),
    [performanceInsights]
  );

  const serviceColors = useMemo(() => {
    const analysis = performanceInsights?.serviceTypeAnalysis || [];
    const revenueRows = performanceInsights?.revenueBreakdown || [];
    const names = [
      ...new Set([
        ...analysis.map((s) => s.name),
        ...revenueRows.map((r) => r.name),
      ]),
    ];
    return buildServiceColorMap(names);
  }, [performanceInsights]);

  const jobTrend = performanceInsights?.jobCompletionTrend || [];
  const reviewTrend = operationalHealth?.reviewTrend || [];
  const serviceLoad = operationalHealth?.serviceLoad || [];
  const delayData = operationalHealth?.delayCausesDistribution || [];

  const customerSegments = useMemo(() => {
    if (!operationalHealth?.customerSegmentation) return null;
    const { returning = 0, new: newPct = 0 } = operationalHealth.customerSegmentation;
    if ((returning || 0) + (newPct || 0) <= 0) return null;
    return { returning, newPct };
  }, [operationalHealth]);

  const jobPipelineFigure = useMemo(() => {
    if (!jobTrend.length) return null;
    const dates = jobTrend.map((d) => d.date);
    const totals = jobTrend.map((d) => Number(d.total) || 0);
    const completed = jobTrend.map((d) => Number(d.completed) || 0);
    const delayed = jobTrend.map((d) => Number(d.delayed) || 0);
    const reimage = jobTrend.map((d) => Number(d.reimage) || 0);
    const completionPct = totals.map((t, i) => {
      const c = completed[i];
      return t > 0 ? Math.round((c / t) * 1000) / 10 : 0;
    });
    const customdata = dates.map((_, i) => [reimage[i]]);

    const fmtCount = '%{x|%d %b}<br><b>%{fullData.name}</b>: %{y}<extra></extra>';
    const data = [
      {
        x: dates,
        y: totals,
        name: 'New jobs',
        type: 'scatter',
        mode: 'lines',
        line: { color: '#94A3B8', width: 2, shape: 'spline' },
        hovertemplate: fmtCount,
      },
      {
        x: dates,
        y: completed,
        name: 'Completed',
        type: 'scatter',
        mode: 'lines',
        line: { color: COLORS.success, width: 2.5, shape: 'spline' },
        fill: 'tozeroy',
        fillcolor: 'rgba(16,185,129,0.14)',
        hovertemplate: fmtCount,
      },
      {
        x: dates,
        y: delayed,
        name: 'Delayed (flagged)',
        type: 'scatter',
        mode: 'lines',
        line: { color: COLORS.danger, width: 2, dash: 'dot', shape: 'spline' },
        hovertemplate: fmtCount,
      },
      {
        x: dates,
        y: completionPct,
        name: 'Completion rate',
        type: 'scatter',
        mode: 'lines+markers',
        yaxis: 'y2',
        line: { color: '#7C3AED', width: 2, shape: 'spline' },
        marker: { size: 5, color: '#7C3AED' },
        customdata,
        hovertemplate:
          '%{x|%d %b}<br><b>Completion rate</b>: %{y}%<br>Re-image (same day): %{customdata[0]}<extra></extra>',
      },
    ];
    return {
      data,
      layout: baseLayout({
        hovermode: 'x unified',
        showlegend: true,
        legend: { orientation: 'h', yanchor: 'bottom', y: 1.1, x: 0, font: { size: 9 } },
        margin: { t: 2, r: 48, b: 32, l: 44 },
        xaxis: {
          title: '',
          tickformat: '%d %b',
          gridcolor: '#EEF0F2',
          zeroline: false,
        },
        yaxis: {
          title: 'Job count',
          titlefont: { size: 10 },
          gridcolor: '#EEF0F2',
          zeroline: false,
          rangemode: 'tozero',
          side: 'left',
        },
        yaxis2: {
          title: '% completed',
          titlefont: { size: 10 },
          overlaying: 'y',
          side: 'right',
          showgrid: false,
          zeroline: false,
          range: [0, 105],
          tickformat: '.1f',
        },
      }),
    };
  }, [jobTrend]);

  const customerPieFigure = useMemo(() => {
    if (!customerSegments) return null;
    return {
      data: [
        {
          type: 'pie',
          labels: ['Returning customers', 'New customers'],
          values: [customerSegments.returning, customerSegments.newPct],
          hole: 0.55,
          marker: {
            colors: [COLORS.success, COLORS.info],
            line: { color: '#FFFFFF', width: 2 },
          },
          textinfo: 'label+percent',
          textposition: 'inside',
          textfont: { size: 10 },
          hovertemplate:
            '<b>%{label}</b><br>Share: %{percent}<br>Value: %{value}%<extra></extra>',
        },
      ],
      layout: baseLayout({
        showlegend: false,
        margin: { t: 4, r: 4, b: 4, l: 4 },
        annotations: [
          {
            text: 'Mix',
            x: 0.5,
            y: 0.5,
            xref: 'paper',
            yref: 'paper',
            showarrow: false,
            font: { size: 11, color: COLORS.body, family: 'Inter, system-ui, sans-serif' },
          },
        ],
      }),
    };
  }, [customerSegments]);

  const delayBarFigure = useMemo(() => {
    const rows = [...delayData].sort((a, b) => (b.minutes || 0) - (a.minutes || 0)).slice(0, 10);
    if (!rows.length) return null;
    const reasons = rows.map((r) => truncateLabel(String(r.reason || 'Unknown'), 28));
    const minutes = rows.map((r) => r.minutes || 0);
    return {
      data: [
        {
          type: 'bar',
          orientation: 'h',
          y: reasons,
          x: minutes,
          marker: {
            color: minutes.map((_, i) => [COLORS.danger, COLORS.warning, COLORS.graph1, COLORS.info][i % 4]),
          },
          hovertemplate: '<b>%{y}</b><br>Delay time: %{x} min<extra></extra>',
        },
      ],
      layout: baseLayout({
        showlegend: false,
        xaxis: { title: 'Minutes', titlefont: { size: 10 }, gridcolor: '#EEF0F2', zeroline: false },
        yaxis: { automargin: true, tickfont: { size: 9 } },
        margin: { t: 4, r: 8, b: 28, l: 8 },
      }),
    };
  }, [delayData]);

  const topServicesVolumeFigure = useMemo(() => {
    const rows = [...(performanceInsights?.serviceTypeAnalysis || [])]
      .sort((a, b) => (b.count || 0) - (a.count || 0))
      .slice(0, 8);
    if (!rows.length) return null;
    const labels = rows.map((r) => truncateLabel(String(r.name), 24));
    const counts = rows.map((r) => r.count || 0);
    const avgTimes = rows.map((r) => r.avgTime || 0);
    const customdata = rows.map((r, i) => [r.name, avgTimes[i]]);
    return {
      data: [
        {
          type: 'bar',
          orientation: 'h',
          y: labels,
          x: counts,
          marker: {
            color: rows.map((r) => serviceColors[r.name] || COLORS.graph1),
          },
          customdata,
          hovertemplate:
            '<b>%{customdata[0]}</b><br>Jobs: %{x}<br>Avg time: %{customdata[1]} min<extra></extra>',
        },
      ],
      layout: baseLayout({
        showlegend: false,
        xaxis: { title: 'Jobs', titlefont: { size: 10 }, gridcolor: '#EEF0F2', zeroline: false },
        yaxis: { automargin: true, tickfont: { size: 9 } },
        margin: { t: 4, r: 12, b: 28, l: 8 },
      }),
    };
  }, [performanceInsights, serviceColors]);

  const servicesFigure = useMemo(() => {
    if (!mergedServices.length) return null;
    const sym = getCurrSym();
    const customdata = mergedServices.map((s) => [
      s.name,
      formatMoney(s.revenue),
      s.jobs,
      s.avgTime,
    ]);
    return {
      data: [
        {
          type: 'bar',
          x: mergedServices.map((s) => s.displayName),
          y: mergedServices.map((s) => s.revenue),
          name: `Revenue (${sym})`,
          marker: {
            color: mergedServices.map((s) => serviceColors[s.name] || COLORS.graph1),
            line: { width: 0 },
          },
          yaxis: 'y',
          customdata,
          hovertemplate:
            '<b>%{customdata[0]}</b><br>Revenue: %{customdata[1]}<br>Jobs: %{customdata[2]}<br>Avg completion: %{customdata[3]} min<extra></extra>',
        },
        {
          type: 'scatter',
          mode: 'lines+markers',
          x: mergedServices.map((s) => s.displayName),
          y: mergedServices.map((s) => s.jobs),
          name: 'Job count',
          yaxis: 'y2',
          line: { color: COLORS.info, width: 3 },
          marker: { size: 8, color: COLORS.info, line: { color: '#fff', width: 1 } },
          hovertemplate: '<b>%{x}</b><br>Jobs: %{y}<extra></extra>',
        },
      ],
      layout: baseLayout({
        barmode: 'group',
        showlegend: true,
        legend: { orientation: 'h', y: 1.14, x: 0, font: { size: 9 } },
        margin: { t: 2, r: 44, b: 52, l: 44 },
        xaxis: {
          tickangle: -22,
          tickfont: { size: 9 },
          gridcolor: '#EEF0F2',
        },
        yaxis: {
          title: `Revenue (${sym})`,
          titlefont: { size: 10 },
          side: 'left',
          gridcolor: '#EEF0F2',
          zeroline: false,
          separatethousands: true,
        },
        yaxis2: {
          title: 'Jobs',
          titlefont: { size: 10 },
          overlaying: 'y',
          side: 'right',
          showgrid: false,
          zeroline: false,
        },
      }),
    };
  }, [mergedServices, serviceColors, formatMoney, getCurrSym]);

  const locationFigure = useMemo(() => {
    const locs = [...serviceLoad].sort((a, b) => (b.jobs || 0) - (a.jobs || 0));
    if (!locs.length) return null;
    const labels = locs.map((l) => truncateLabel(String(l.location || '—'), 22));
    const completed = locs.map((l) => Number(l.completed) || 0);
    const open = locs.map((l) => {
      const j = Number(l.jobs) || 0;
      const c = Number(l.completed) || 0;
      return Math.max(0, j - c);
    });
    const customdata = locs.map((l) => [l.jobs, l.delayed || 0]);
    return {
      data: [
        {
          type: 'bar',
          orientation: 'h',
          y: labels,
          x: completed,
          name: 'Completed',
          marker: { color: COLORS.success },
          hovertemplate:
            '<b>%{y}</b><br>Completed: %{x}<br>Total jobs: %{customdata[0]}<br>Delayed (flagged): %{customdata[1]}<extra></extra>',
          customdata,
        },
        {
          type: 'bar',
          orientation: 'h',
          y: labels,
          x: open,
          name: 'Not completed',
          marker: { color: '#CBD5E1' },
          hovertemplate:
            '<b>%{y}</b><br>Not completed: %{x}<br>Total jobs: %{customdata[0]}<br>Delayed (flagged): %{customdata[1]}<extra></extra>',
          customdata,
        },
      ],
      layout: baseLayout({
        barmode: 'stack',
        showlegend: true,
        legend: { orientation: 'h', y: 1.12, x: 0, font: { size: 9 } },
        xaxis: { title: 'Jobs', titlefont: { size: 10 }, gridcolor: '#EEF0F2', zeroline: false },
        yaxis: { automargin: true, tickfont: { size: 9 } },
        margin: { t: 4, r: 8, b: 28, l: 8 },
      }),
    };
  }, [serviceLoad]);

  const reviewFigure = useMemo(() => {
    if (!reviewTrend.length) return null;
    const dates = reviewTrend.map((d) => d.date);
    const ratings = reviewTrend.map((d) => Number(d.rating) || 0);
    const text = ratings.map((r) => (r > 0 ? `${r.toFixed(2)} ★ avg` : 'No reviews'));
    return {
      data: [
        {
          type: 'scatter',
          mode: 'lines+markers',
          x: dates,
          y: ratings,
          line: { color: COLORS.warning, width: 2.5, shape: 'spline' },
          marker: { size: 7, color: COLORS.warning, line: { color: '#fff', width: 1 } },
          fill: 'tozeroy',
          fillcolor: 'rgba(245,158,11,0.08)',
          text,
          hovertemplate: '<b>%{x|%d %b %Y}</b><br>%{text}<extra></extra>',
        },
      ],
      layout: baseLayout({
        showlegend: false,
        margin: { t: 4, r: 8, b: 28, l: 36 },
        xaxis: { tickformat: '%d %b', tickfont: { size: 9 }, gridcolor: '#EEF0F2', zeroline: false },
        yaxis: {
          title: 'Avg rating',
          titlefont: { size: 10 },
          range: [0, 5.5],
          gridcolor: '#EEF0F2',
          zeroline: false,
        },
      }),
    };
  }, [reviewTrend]);

  const hasDelayChart = Boolean(delayBarFigure);
  const hasInsights = performanceInsights != null;
  const hasHealth = operationalHealth != null;
  if (!hasInsights && !hasHealth) return null;

  const plotStyleFill = { width: '100%', height: '100%' };

  return (
    <>
      <style>{`
        .reports-analytics-grid {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
          margin-top: 0.25rem;
        }
        .reports-analytics-row1 {
          display: grid;
          grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
          gap: 0.75rem;
          align-items: stretch;
          min-height: min(52vh, 560px);
        }
        .reports-pipeline-card {
          display: flex;
          flex-direction: column;
          min-height: 0;
          height: 100%;
        }
        .reports-row1-side {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
          min-height: 0;
          height: 100%;
        }
        .reports-row1-side .reports-side-top {
          flex: 0 0 auto;
        }
        .reports-row1-side .reports-side-bottom {
          flex: 1 1 auto;
          display: flex;
          flex-direction: column;
          min-height: 0;
        }
        .reports-analytics-grid .r-span-12 { width: 100%; }
        .reports-analytics-grid .r-span-6-row {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 0.75rem;
          width: 100%;
        }
        .reports-plot-wrap .js-plotly-plot .plotly .modebar { top: 4px; right: 4px; }
        @media (max-width: 1100px) {
          .reports-analytics-row1 {
            grid-template-columns: 1fr;
            min-height: 0;
          }
          .reports-pipeline-card {
            min-height: min(420px, 70vh);
          }
          .reports-analytics-grid .r-span-6-row {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      <div className="reports-analytics-grid">
        <div className="reports-analytics-row1">
          <div
            className="reports-pipeline-card reports-plot-wrap"
            style={{ ...card }}
          >
            <h3 style={titleSm}>Job pipeline (daily)</h3>
            <p style={subtitle}>
              New jobs, completions, delayed flags, and completion rate (right axis). Re-image count in completion hover.
            </p>
            <PlotFill>
              {jobPipelineFigure ? (
                <Plot
                  data={jobPipelineFigure.data}
                  layout={jobPipelineFigure.layout}
                  config={plotConfig}
                  style={plotStyleFill}
                  useResizeHandler
                />
              ) : (
                <ChartEmptyState message="No job trend data in this period" icon={Activity} />
              )}
            </PlotFill>
          </div>

          <div className="reports-row1-side">
            <div className="reports-side-top reports-plot-wrap" style={{ ...card }}>
              <h3 style={titleSm}>Customer mix</h3>
              <PlotHostFixed height={H.pie}>
                {customerPieFigure ? (
                  <Plot
                    data={customerPieFigure.data}
                    layout={customerPieFigure.layout}
                    config={plotConfig}
                    style={plotStyleFill}
                    useResizeHandler
                  />
                ) : (
                  <ChartEmptyState message="No customer mix data yet" icon={Users} />
                )}
              </PlotHostFixed>
            </div>

            <div className="reports-side-bottom reports-plot-wrap" style={{ ...card }}>
              {hasDelayChart ? (
                <>
                  <h3 style={titleSm}>Delay causes (time)</h3>
                  <p style={subtitle}>Attributed delay minutes by reason (top causes).</p>
                  <PlotFill>
                    <Plot
                      data={delayBarFigure.data}
                      layout={delayBarFigure.layout}
                      config={plotConfig}
                      style={plotStyleFill}
                      useResizeHandler
                    />
                  </PlotFill>
                </>
              ) : (
                <>
                  <h3 style={titleSm}>Top services by jobs</h3>
                  <p style={subtitle}>
                    Job volume when delay breakdown isn’t available — pairs with revenue chart below.
                  </p>
                  <PlotFill>
                    {topServicesVolumeFigure ? (
                      <Plot
                        data={topServicesVolumeFigure.data}
                        layout={topServicesVolumeFigure.layout}
                        config={plotConfig}
                        style={plotStyleFill}
                        useResizeHandler
                      />
                    ) : (
                      <ChartEmptyState message="No service job counts in this period" icon={Layers} />
                    )}
                  </PlotFill>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="r-span-12 reports-plot-wrap" style={{ ...card }}>
          <h3 style={titleSm}>Revenue & jobs by service</h3>
          <p style={subtitle}>
            Hover a bar for revenue, job count, and average completion time per service.
          </p>
          <PlotHostFixed height={H.services}>
            {servicesFigure ? (
              <Plot
                data={servicesFigure.data}
                layout={servicesFigure.layout}
                config={plotConfig}
                style={plotStyleFill}
                useResizeHandler
              />
            ) : (
              <ChartEmptyState message="No service-level revenue or job data" icon={DollarSign} />
            )}
          </PlotHostFixed>
        </div>

        <div className="r-span-6-row">
          <div className="reports-plot-wrap" style={{ ...card }}>
            <h3 style={titleSm}>Location workload</h3>
            <p style={subtitle}>
              Completed vs not completed (hover shows totals and delayed flags).
            </p>
            <PlotHostFixed height={H.location}>
              {locationFigure ? (
                <Plot
                  data={locationFigure.data}
                  layout={locationFigure.layout}
                  config={plotConfig}
                  style={plotStyleFill}
                  useResizeHandler
                />
              ) : (
                <ChartEmptyState message="No location load data" icon={Briefcase} />
              )}
            </PlotHostFixed>
          </div>

          <div className="reports-plot-wrap" style={{ ...card }}>
            <h3 style={titleSm}>Review trend ({timeRange} days)</h3>
            <p style={subtitle}>
              Daily average stars; zero means no reviews that day.
            </p>
            <PlotHostFixed height={H.reviews}>
              {reviewFigure ? (
                <Plot
                  data={reviewFigure.data}
                  layout={reviewFigure.layout}
                  config={plotConfig}
                  style={plotStyleFill}
                  useResizeHandler
                />
              ) : (
                <ChartEmptyState message="No review data in this period" icon={Star} />
              )}
            </PlotHostFixed>
          </div>
        </div>
      </div>
    </>
  );
}
