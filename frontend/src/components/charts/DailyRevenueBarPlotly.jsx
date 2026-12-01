import React, { useMemo } from 'react';
import Plotly from 'plotly.js-dist-min';
import createPlotlyComponent from 'react-plotly.js/factory';

const Plot = createPlotlyComponent(Plotly);

const plotConfig = {
  displayModeBar: true,
  displaylogo: false,
  responsive: true,
  modeBarButtonsToRemove: ['lasso2d', 'select2d'],
};

/**
 * Weekly daily revenue bars (tier1/tier2 dashboards). Matches prior Recharts styling.
 */
export default function DailyRevenueBarPlotly({
  data,
  formatMoney,
  getCurrSym,
  primaryColor = '#FF7A00',
  accentColor = '#FFA94D',
  bodyColor = '#4B4B4B',
  borderColor = '#E5E5E5',
}) {
  const sym = typeof getCurrSym === 'function' ? getCurrSym() : '';

  const { plotData, layout } = useMemo(() => {
    const x = data.map((d) => d.day);
    const y = data.map((d) => d.revenue);
    const markerColors = data.map((_, i) =>
      i === data.length - 1 ? accentColor : primaryColor
    );
    const hoverLabels = data.map((d) => formatMoney(d.revenue));

    const trace = {
      type: 'bar',
      x,
      y,
      marker: {
        color: markerColors,
        line: { width: 0 },
        cornerradius: 2,
      },
      customdata: hoverLabels,
      hovertemplate: '<b>%{x}</b><br>Revenue: %{customdata}<extra></extra>',
    };

    const tickText = (v) => {
      if (v === 0) return `${sym}0`;
      if (Math.abs(v) >= 1000) return `${sym}${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
      return `${sym}${v}`;
    };

    const maxY = Math.max(...y, 0);
    const tickCount = 5;
    const rawStep = maxY / Math.max(tickCount - 1, 1) || 1;
    const pow10 = 10 ** Math.floor(Math.log10(rawStep));
    const step = Math.ceil(rawStep / pow10) * pow10;
    const tickvals = [];
    for (let t = 0; t <= maxY + step * 0.01; t += step) {
      tickvals.push(t);
      if (tickvals.length > 8) break;
    }
    if (tickvals.length === 0 || tickvals[tickvals.length - 1] < maxY) {
      const last = tickvals.length ? tickvals[tickvals.length - 1] : 0;
      if (maxY > last) tickvals.push(Math.ceil(maxY / step) * step);
    }

    return {
      plotData: [trace],
      layout: {
        autosize: true,
        margin: { t: 8, r: 8, b: 36, l: 44 },
        paper_bgcolor: 'transparent',
        plot_bgcolor: '#FAFAFA',
        font: { family: 'Inter, system-ui, sans-serif', size: 10, color: bodyColor },
        hoverlabel: {
          bgcolor: '#FFFFFF',
          bordercolor: borderColor,
          font: { family: 'Inter, system-ui, sans-serif', size: 11 },
        },
        xaxis: {
          tickfont: { size: 10, color: bodyColor },
          showgrid: true,
          gridcolor: '#f2f2f2',
          zeroline: false,
        },
        yaxis: {
          tickmode: 'array',
          tickvals,
          ticktext: tickvals.map(tickText),
          tickfont: { size: 10, color: bodyColor },
          showgrid: true,
          gridcolor: '#f2f2f2',
          zeroline: false,
        },
        bargap: 0.28,
        showlegend: false,
      },
    };
  }, [data, formatMoney, sym, primaryColor, accentColor, bodyColor, borderColor]);

  return (
    <Plot
      data={plotData}
      layout={layout}
      config={plotConfig}
      style={{ width: '100%', height: '100%', minHeight: 150 }}
      useResizeHandler
    />
  );
}
