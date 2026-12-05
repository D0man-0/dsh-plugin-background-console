/**
 * Browser-half smoke test for the background job windows.
 *
 * Loads `client.js` in a VM sandbox with a fake module loader, React, Client
 * context, and jobs service, then exercises registration and the window store
 * without a browser. Components are not rendered.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import vm from 'node:vm'
import assert from 'node:assert/strict'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')

const React = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Component: class Component {
    constructor(props) {
      this.props = props
      this.state = {}
    }
  },
  Fragment: Symbol('Fragment'),
  memo: component => component,
  useCallback: fn => fn,
  useEffect: () => {},
  useMemo: fn => fn(),
  useRef: value => ({ current: value }),
  useState: value => [typeof value === 'function' ? value() : value, () => {}],
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
}

const styleTags = []
const document = {
  querySelector: () => null,
  createElement: () => ({ dataset: {}, textContent: '', remove() {} }),
  head: { appendChild: tag => { styleTags.push(tag) } },
  body: {},
  addEventListener: () => {},
  removeEventListener: () => {},
}

let definition
const storage = new Map()
const sandbox = {
  console,
  document,
  window: {
    innerWidth: 1440,
    innerHeight: 900,
    addEventListener: () => {},
    removeEventListener: () => {},
    localStorage: {
      getItem: key => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => { storage.set(key, String(value)) },
      removeItem: key => { storage.delete(key) },
    },
    __ModuleLoader__: { load: value => { definition = value } },
  },
  queueMicrotask,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
}
sandbox.globalThis = sandbox
vm.runInNewContext(source, sandbox, { filename: 'client.js' })

assert.equal(definition?.id, 'dsh-plugin-background-console', 'module id')
const plugin = definition.factory(id => {
  if (id === 'react') return React
  if (id === 'react-dom') return { createPortal: (node, container) => ({ portal: node, container }) }
  throw new Error(`unexpected require: ${id}`)
})
assert.deepEqual([...plugin.inject], ['slots', 'locale'], 'required services')

// ------------------------------------------------------------------- fakes

const jobs = {
  snapshot: { rows: {}, observed: {} },
  listeners: new Set(),
  watched: [],
  observed: [],
  state: {
    getSnapshot() { return jobs.snapshot },
    subscribe(listener) {
      jobs.listeners.add(listener)
      return () => { jobs.listeners.delete(listener) }
    },
  },
  watchRows(sessionId) {
    jobs.watched.push(sessionId)
    return () => { jobs.watched = jobs.watched.filter(value => value !== sessionId) }
  },
  observe(sessionId, id) {
    jobs.observed.push(id)
    return () => { jobs.observed = jobs.observed.filter(value => value !== id) }
  },
}

const registrations = []
const effects = []
let dictionaries

const ctx = {
  effect(fn, label) {
    effects.push({ label, dispose: fn() })
    return () => {}
  },
  locale: {
    register(namespace, value) {
      dictionaries = { namespace, dictionaries: value }
      return () => {}
    },
    bind: () => key => key,
  },
  slots: {
    inject(name, callback) {
      callback()
      return () => {}
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
  inject(deps, callback) {
    assert.ok(deps.includes('jobs'), 'declares the optional jobs dependency')
    return callback({ ...ctx, jobs })
  },
}

plugin.apply(ctx)

// ------------------------------------------------------------ registrations

const byId = name => registrations.filter(entry => entry.options.name === name)
const header = byId('conversation.session.header.actions')
const overlay = byId('shell.overlay')
assert.equal(header.length, 1, 'one header trigger')
assert.equal(header[0].options.id, 'background-console')
assert.equal(header[0].options.order, 14)
assert.equal(overlay.length, 1, 'one window layer')
assert.equal(overlay[0].options.id, 'background-console')
assert.equal(overlay[0].options.order, 41)
assert.ok(styleTags.length === 1, 'stylesheet mounted once')
assert.ok(effects.some(entry => entry.label.includes('styles')), 'stylesheet effect owned')
assert.ok(effects.some(entry => entry.label.includes('dictionaries')), 'dictionary effect owned')

// -------------------------------------------------------------- dictionaries

assert.equal(dictionaries?.namespace, 'backgroundConsole')
const locales = dictionaries.dictionaries
assert.deepEqual(Object.keys(locales).sort(), ['en', 'ru', 'zh'], 'en, ru, zh dictionaries')
const enKeys = Object.keys(locales.en).sort()
for (const locale of ['ru', 'zh']) {
  assert.deepEqual(Object.keys(locales[locale]).sort(), enKeys, `${locale} keys match en`)
}
const used = new Set([...source.matchAll(/\bt\('([^']+)'/g)].map(match => match[1]))
const JOB_STATUSES = ['running', 'stopping', 'completed', 'killed', 'failed']
for (const key of enKeys) {
  // Status labels are selected by a template: `t(`status.${status}`)`.
  const dynamic = key.startsWith('status.')
  assert.ok(
    dynamic ? JOB_STATUSES.includes(key.slice('status.'.length)) : used.has(key),
    `key is used: ${key}`,
  )
  assert.ok(locales.en[key].length > 0, `en value is non-empty: ${key}`)
  assert.equal(typeof locales.ru[key], 'string', `ru value is text: ${key}`)
  assert.equal(typeof locales.zh[key], 'string', `zh value is text: ${key}`)
}

// ---------------------------------------------------------------- operations

const face = header[0].options.inject()
assert.equal(face.jobs, jobs, 'trigger sees the jobs service')
assert.equal(typeof face.api.open, 'function', 'trigger gets the window api')
const store = face.hooks.windows
assert.equal(typeof store.getSnapshot, 'function')
assert.equal(typeof store.subscribe, 'function')

let notifications = 0
store.subscribe(() => { notifications += 1 })

const jobA = { id: 'bash-1', kind: 'bash', label: 'npm run build', status: 'running', startedAt: 1000, output: { total: 2048 } }
const jobB = { id: 'bash-2', kind: 'bash', label: 'npm test', status: 'completed', startedAt: 900, finishedAt: 1500, output: { total: 40 } }

assert.equal(store.getSnapshot().windows.length, 0, 'no windows at start')

face.api.open('session-a', jobA)
assert.equal(store.getSnapshot().windows.length, 1, 'one job, one window')
const first = store.getSnapshot().windows[0]
assert.equal(first.jobId, 'bash-1', 'window bound to the job')
assert.equal(first.sessionId, 'session-a', 'window bound to the chat')
assert.equal(first.label, 'npm run build', 'window keeps the job label')
assert.equal(first.kind, 'bash', 'window keeps the job kind')
assert.equal(notifications, 1, 'store notified')
assert.ok(first.x >= 0 && first.x + first.width <= 1440, 'window fits horizontally')
assert.ok(first.y >= 0 && first.y + first.height <= 900, 'window fits vertically')
assert.ok(first.z > 0, 'window has a stacking order')
assert.equal(first.maximized, false, 'wide viewport opens a floating window')

// The same job focuses its window instead of opening a second one.
face.api.open('session-a', jobA)
assert.equal(store.getSnapshot().windows.length, 1, 'no duplicate window for one job')

face.api.open('session-a', jobB)
assert.equal(store.getSnapshot().windows.length, 2, 'second job, second window')
assert.notEqual(
  store.getSnapshot().windows[0].x,
  store.getSnapshot().windows[1].x,
  'cascade offsets the second window',
)

face.api.toggle('session-a', jobB)
assert.equal(store.getSnapshot().windows.length, 1, 'toggle closes that job window')
face.api.toggle('session-a', jobB)
assert.equal(store.getSnapshot().windows.length, 2, 'toggle reopens it')

const targetId = store.getSnapshot().windows[0].id
face.api.toggleMaximize(targetId)
assert.equal(store.getSnapshot().windows[0].maximized, true, 'maximize')
face.api.toggleMaximize(targetId)
assert.equal(store.getSnapshot().windows[0].maximized, false, 'restore')

face.api.remember(targetId, { x: 100, y: 120, width: 500, height: 400 })
const remembered = store.getSnapshot().windows.find(win => win.id === targetId)
assert.deepEqual(
  { x: remembered.x, y: remembered.y, w: remembered.width, h: remembered.height },
  { x: 100, y: 120, w: 500, h: 400 },
  'geometry remembered',
)

face.api.open('session-b', { id: 'bash-3', kind: 'bash', label: 'other chat', status: 'running', startedAt: 1200, output: { total: 1 } })
assert.equal(store.getSnapshot().windows.length, 3, 'windows from another chat coexist')

// The same job opened from another chat moves into that chat's layout.
face.api.open('session-c', { id: 'bash-3', kind: 'bash', label: 'other chat', status: 'running', startedAt: 1200, output: { total: 1 } })
assert.equal(store.getSnapshot().windows.length, 3, 'one window per job')
assert.equal(
  store.getSnapshot().windows.find(win => win.jobId === 'bash-3').sessionId,
  'session-c',
  'layout follows the opening chat',
)

face.api.closeSession('session-c')
assert.equal(store.getSnapshot().windows.length, 2, 'close-session drops that chat only')

face.api.closeSession('session-a')
assert.equal(store.getSnapshot().windows.length, 0, 'close-session empties the last layout')

face.api.open('session-a', jobA)
await new Promise(resolve => setTimeout(resolve, 350))
const savedRaw = storage.get('dsh-plugin-background-console/layout/v1')
assert.ok(typeof savedRaw === 'string', 'layout persisted')
const saved = JSON.parse(savedRaw)
assert.equal(saved.length, 1, 'one persisted window')
assert.equal(saved[0].jobId, 'bash-1')
assert.equal(saved[0].sessionId, 'session-a')
assert.equal(saved[0].text, undefined, 'stream state is not persisted')

face.api.close(store.getSnapshot().windows[0].id)
assert.equal(store.getSnapshot().windows.length, 0, 'close removes one window')
face.api.closeAll()
assert.equal(store.getSnapshot().windows.length, 0, 'close-all is idempotent')

// ------------------------------------------------------------- style contract

for (const className of ['dbc-trigger', 'dbc-menu', 'dbc-menu-body', 'dbc-row', 'dbc-group', 'dbc-group-label', 'dbc-caret', 'dbc-window', 'dbc-titlebar', 'dbc-meta', 'dbc-body', 'dbc-pre', 'dbc-resize']) {
  assert.ok(source.includes(`.${className}`), `stylesheet defines .${className}`)
  assert.ok(source.includes(className), `markup uses ${className}`)
}
assert.ok(source.includes('.dbc-row{box-sizing:border-box'), 'menu rows are border-box')
assert.ok(source.includes('.dbc-row-title{display:block'), 'row titles ellipsize as block boxes')
assert.ok(source.includes('pointerEvents'), 'layer opts out of pointer events')
assert.ok(!/\bimport\s/.test(source), 'client bundle has no ESM imports')
assert.ok(!/<[a-z][a-z0-9]*[\s>]/i.test(source.replace(/`[\s\S]*?`/g, '')), 'no JSX in the bundle')

console.log('background-console smoke test: OK')
console.log(`  registrations: ${registrations.map(entry => entry.options.name).join(', ')}`)
console.log(`  dictionary keys: ${enKeys.length} x ${Object.keys(locales).length} locales`)
