import { init, use as registerCharts } from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, TitleComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { ChartKind } from './word-insert';

registerCharts([BarChart, LineChart, PieChart, GridComponent, TitleComponent, CanvasRenderer]);

export function renderChart(
  canvas: HTMLCanvasElement,
  kind: ChartKind,
  title: string,
  data: { name: string; value: number }[],
) {
  const chart = init(canvas, undefined, {
    renderer: 'canvas',
    width: 600,
    height: 330,
    devicePixelRatio: 2,
  });
  try {
    const pie = kind === 'pie';
    chart.setOption({
      animation: false,
      backgroundColor: '#fff',
      color: [
        '#3166c6',
        '#23a190',
        '#f1a642',
        '#8c6bd8',
        '#de6c67',
        '#5caad8',
        '#506288',
        '#94b85c',
      ],
      title: {
        text: title,
        left: 'center',
        top: 8,
        textStyle: {
          fontSize: 19,
          color: '#1c304c',
          fontWeight: 600,
          width: 550,
          overflow: 'truncate',
        },
      },
      ...(pie
        ? {}
        : {
            grid: { left: 18, right: 22, top: title ? 65 : 32, bottom: 18 },
            xAxis: {
              type: 'category',
              data: data.map((d) => d.name),
              axisTick: { show: false },
              axisLine: { lineStyle: { color: '#c4ccdc' } },
              axisLabel: {
                color: '#485673',
                fontSize: 14,
                interval: 0,
                width: Math.floor(480 / data.length),
                overflow: 'truncate',
              },
            },
            yAxis: {
              type: 'value',
              axisLabel: { fontSize: 13 },
              splitLine: { lineStyle: { color: '#e6ebf4' } },
            },
          }),
      series: [
        pie
          ? {
              type: 'pie',
              data,
              center: ['50%', title ? '55%' : '50%'],
              radius: '64%',
              label: { formatter: '{b}  {d}%', fontSize: 14, width: 140, overflow: 'truncate' },
            }
          : {
              type: kind,
              data,
              barMaxWidth: 70,
              symbolSize: 10,
              lineStyle: { width: 3 },
              label: { show: true, position: 'top', fontSize: 14, color: '#223857' },
            },
      ],
    });
    return canvas.toDataURL('image/png');
  } finally {
    chart.dispose();
  }
}
