import { createStore, For, onSettled, Show } from 'solid-js'
import { useParams } from '@solidjs/router'
import { api } from '../lib/api'
import { formatDuration, formatNumber, plural, unitLabel } from '../lib/format'
import { ErrorPanel, Icon, InstructionsLink, PageHeader, PageLoading } from '../components/ui'
import SessionChart from '../components/SessionChart'

const SESSIONS = 20

/** "24 Nov" */
function shortDate(iso) {
  if (!iso) return '?'
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/** "10 reps × 60 kg" style description of one logged set. */
function describeSet(log, unit) {
  const parts = []
  if (log.reps > 0) parts.push(plural(log.reps, 'rep'))
  if (log.duration > 0) parts.push(formatDuration(log.duration))
  const text = parts.join(', ') || 'Done'
  return log.weight > 0 ? `${text} × ${formatNumber(log.weight)} ${unit}` : text
}

/** Totals for each session, oldest first. */
function summarise(sessions, unit) {
  return sessions.map((session) => {
    const logs = session.logs
    return {
      id: session.workout_session_id,
      label: shortDate(session.finished),
      when: session.finished_display || shortDate(session.finished),
      sets: logs.length,
      topWeight: Math.max(0, ...logs.map((l) => l.weight || 0)),
      reps: logs.reduce((sum, l) => sum + (l.reps || 0), 0),
      volume: logs.reduce((sum, l) => sum + (l.reps || 0) * (l.weight || 0), 0),
      time: logs.reduce((sum, l) => sum + (l.duration || 0), 0),
      details: logs.map((l, i) => `Set ${i + 1}: ${describeSet(l, unit)}`),
    }
  })
}

/** The measures worth showing for this exercise, in display order. */
function measures(rows, unit) {
  const has = (key) => rows.some((r) => r[key] > 0)
  const weight = (v) => `${formatNumber(v)} ${unit}`
  const volume = (v) => `${Math.round(v).toLocaleString()} ${unit}`
  const list = []
  if (has('topWeight')) {
    list.push({ key: 'topWeight', title: 'Heaviest set', kind: 'line', color: '--series-1', format: weight })
  }
  if (has('reps')) {
    list.push({ key: 'reps', title: 'Total reps', kind: 'bar', color: '--series-2', whole: true, format: (v) => `${formatNumber(v)} reps` })
  }
  if (has('topWeight') && has('reps')) {
    list.push({ key: 'volume', title: 'Volume (reps × weight)', short: 'Volume', kind: 'bar', color: '--series-3', format: volume })
  }
  if (has('time')) {
    list.push({ key: 'time', title: 'Total time', kind: 'bar', color: '--series-4', whole: true, seconds: true, format: formatDuration })
  }
  return list
}

function Change(props) {
  const diff = () => props.now - props.before
  return (
    <Show when={props.before !== undefined && Math.abs(diff()) > 0.001} fallback={<span>same as last time</span>}>
      <span class="inline-flex items-center justify-center gap-0.5">
        <Icon name={diff() > 0 ? 'arrow_upward' : 'arrow_downward'} class="text-sm" />
        {props.format(Math.abs(diff()))}
      </span>
    </Show>
  )
}

function ExerciseProgress(props) {
  const unit = () => unitLabel(props.units)
  const rows = () => summarise(props.exercise.sessions, unit())
  const list = () => measures(rows(), unit())
  const latest = () => rows()[rows().length - 1]
  const before = () => rows()[rows().length - 2]

  return (
    <Show
      when={rows().length > 0}
      fallback={<p class="muted">Nothing logged yet. Finish a workout to see progress here.</p>}
    >
      <div>
        <p class="muted mb-2 text-sm">
          Last session: {latest().when} · {plural(latest().sets, 'set')}
        </p>
        <div class="stats" style={{ 'grid-template-columns': `repeat(${Math.min(3, list().length)}, minmax(0, 1fr))` }}>
          <For each={list().slice(0, 3)}>
            {(m) => (
              <div>
                <strong>{m.format(latest()[m.key])}</strong>
                <span>{m.short || m.title}</span>
                <span>
                  <Show when={before()} fallback="first session">
                    <Change now={latest()[m.key]} before={before()?.[m.key]} format={m.format} />
                  </Show>
                </span>
              </div>
            )}
          </For>
        </div>
      </div>

      <Show
        when={rows().length > 1}
        fallback={<p class="muted text-sm">Finish this exercise in another session to see a trend.</p>}
      >
        <div class="grid gap-x-6 gap-y-8 md:grid-cols-2">
          <For each={list()}>
            {(m) => (
              <SessionChart
                title={m.title}
                kind={m.kind}
                color={m.color}
                format={m.format}
                whole={m.whole}
                seconds={m.seconds}
                labels={rows().map((r) => r.label)}
                values={rows().map((r) => r[m.key])}
                titles={rows().map((r) => r.when)}
                details={rows().map((r) => r.details)}
              />
            )}
          </For>
        </div>
      </Show>

      <details class="session-table">
        <summary>Every session</summary>
        <div class="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th>Session</th>
                <th>Sets</th>
                <For each={list()}>{(m) => <th class="text-right">{m.short || m.title}</th>}</For>
              </tr>
            </thead>
            <tbody>
              <For each={[...rows()].reverse()}>
                {(r) => (
                  <tr>
                    <td>{r.when}</td>
                    <td class="muted">{r.details.map((d) => d.replace(/^Set \d+: /, '')).join(' · ')}</td>
                    <For each={list()}>{(m) => <td class="text-right">{m.format(r[m.key])}</td>}</For>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </div>
      </details>
    </Show>
  )
}

export default function WorkoutLogs() {
  const params = useParams()
  const [page, setPage] = createStore({ loaded: false, error: '', workout: null, exercises: [], units: 'kgs' })

  async function load() {
    try {
      const data = await api.get(`/workouts/${params.workout_id}/logs?sessions=${SESSIONS}`)
      setPage((p) => {
        p.workout = data.workout
        p.exercises = data.exercises
        p.units = data.units
        p.error = ''
        p.loaded = true
      })
    } catch (err) {
      setPage((p) => {
        p.error = err.message
        p.loaded = true
      })
    }
  }

  onSettled(() => {
    load()
  })

  return (
    <Show when={page.loaded} fallback={<PageLoading />}>
      <Show when={!page.error} fallback={<ErrorPanel message={page.error} onRetry={load} />}>
        <PageHeader back="/workouts" eyebrow="Progress" title={page.workout.name} />
        <p class="muted mb-4 text-sm">
          Your last {SESSIONS} sessions of each exercise. Tap a point or bar to see every set from that session.
        </p>
        <div class="flex flex-col gap-4">
          <For each={page.exercises} fallback={<p class="card muted">This workout has no exercises yet.</p>}>
            {(exercise) => (
              <article class="card flex flex-col gap-6">
                <div>
                  <h2 class="text-2xl font-bold">{exercise.name}</h2>
                  <InstructionsLink url={exercise.info_url} favicon={exercise.info_url_favicon} />
                </div>
                <ExerciseProgress exercise={exercise} units={page.units} />
              </article>
            )}
          </For>
        </div>
      </Show>
    </Show>
  )
}
