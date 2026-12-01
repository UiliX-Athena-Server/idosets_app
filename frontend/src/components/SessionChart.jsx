import { onSettled } from 'solid-js'
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js'

Chart.register(BarController, BarElement, LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip)

/**
 * One measure across workout sessions (one point or bar per session).
 *
 * props: title, kind ('line' | 'bar'), labels (string[]), values (number[]),
 *        color (CSS variable name, e.g. '--series-1'), format(value) -> string,
 *        whole (only whole-number ticks), seconds (values are seconds: ticks on
 *        round minutes / half minutes), titles (string[], tooltip heading
 *        per session), details (string[][], tooltip lines per session)
 */
export default function SessionChart(props) {
  let canvas

  onSettled(() => {
    const styles = getComputedStyle(document.documentElement)
    const css = (name, fallback) => styles.getPropertyValue(name).trim() || fallback
    const color = css(props.color, '#3987e5')
    const text = css('--text-muted', '#999')
    const grid = css('--border', 'rgba(128,128,128,0.2)')
    const surface = css('--bg', '#1e242f')
    const format = props.format || ((v) => String(v))
    const isBar = props.kind === 'bar'
    const top = Math.max(0, ...props.values)
    const stepSize = props.seconds ? [15, 30, 60, 120, 300, 600, 1800, 3600].find((s) => top / s <= 5) : undefined

    const dataset = isBar
      ? {
          data: props.values,
          backgroundColor: color,
          hoverBackgroundColor: color,
          borderRadius: 4,
          borderSkipped: 'start',
          maxBarThickness: 24,
          categoryPercentage: 0.7,
          barPercentage: 0.9,
        }
      : {
          data: props.values,
          borderColor: color,
          borderWidth: 2,
          pointBackgroundColor: color,
          pointBorderColor: surface,
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointHitRadius: 16,
          tension: 0,
        }

    const chart = new Chart(canvas, {
      type: isBar ? 'bar' : 'line',
      data: { labels: props.labels, datasets: [{ label: props.title, ...dataset }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 8 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false,
            padding: 10,
            callbacks: {
              title: (items) => props.titles?.[items[0].dataIndex] ?? items[0].label,
              label: (item) => `${props.title}: ${format(item.parsed.y)}`,
              afterBody: (items) => props.details?.[items[0].dataIndex] ?? [],
            },
          },
        },
        scales: {
          x: {
            offset: true,
            ticks: { color: text, maxTicksLimit: 6, maxRotation: 0 },
            grid: { display: false },
            border: { color: grid },
          },
          y: {
            beginAtZero: isBar,
            ticks: { color: text, maxTicksLimit: 6, stepSize, precision: props.whole ? 0 : undefined, callback: (v) => format(v) },
            grid: { color: grid },
            border: { display: false },
          },
        },
      },
    })

    return () => chart.destroy()
  })

  return (
    <figure class="chart">
      <figcaption class="field-label">{props.title}</figcaption>
      <div class="chart-canvas">
        <canvas ref={canvas} aria-label={`${props.title}, per workout session`} role="img" />
      </div>
    </figure>
  )
}
