/**
 * Background console, browser half — one window per background job.
 *
 * Mirrors the subagent-windows interaction for background work:
 *
 * - `conversation.session.header.actions` hosts the trigger (a terminal glyph
 *   with the running count). Its menu lists the chat's background jobs; a row
 *   opens or closes that job's own floating window, and the footer opens or
 *   closes them all.
 * - `shell.overlay` hosts the frames. Each frame streams one job's output
 *   through the reference-counted `job.follow` observation and follows it to
 *   the tail, while the roster (`job.list`) keeps its label, status, and size
 *   current. Frames are draggable, resizable, stackable, and maximizable.
 *
 * Nothing is retained beyond the job streams themselves: closing a frame
 * releases its observation, and navigating the main view elsewhere keeps every
 * frame streaming.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-background-console',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React
    const h = React.createElement
    const Fragment = React.Fragment

    const NS = 'backgroundConsole'
    const STYLE_KEY = 'dsh-plugin-background-console/console.css'

    const MIN_WIDTH = 340
    const MIN_HEIGHT = 220
    const EDGE = 20
    const CASCADE_STEP = 26
    const CASCADE_WRAP = 5
    const MENU_WIDTH = 340
    const MAX_LISTED = 20
    const EMPTY_ROWS = []

    // ---------------------------------------------------------------- copy

    const en = {
      'trigger.aria': 'Background job windows',
      'trigger.hint': 'Open background jobs in separate windows',
      'menu.title': 'Background jobs',
      'menu.caption': 'Open a background job in its own floating window.',
      'menu.settled': 'Finished ({count})',
      'menu.empty': 'No background jobs yet',
      'menu.emptyHint': 'Jobs started from this chat appear here.',
      'menu.truncated': 'Showing the newest {shown} of {total} jobs.',
      'action.open': 'Open in a window',
      'action.close': 'Close window',
      'action.openAll': 'Open all ({count})',
      'action.closeAll': 'Close all ({count})',
      'action.maximize': 'Maximize window',
      'action.restore': 'Restore window size',
      'window.title': 'Background job',
      'window.resize': 'Resize window',
      'state.waiting': 'Waiting for output…',
      'state.gap': 'Earlier output was dropped before this point.',
      'state.unlisted': 'This job is no longer available',
      'state.unlistedHint': 'A background job lives only for its run, so this window closes.',
      'status.running': 'running',
      'status.stopping': 'stopping',
      'status.completed': 'done',
      'status.killed': 'stopped',
      'status.failed': 'failed',
    }

    const ru = {
      'trigger.aria': 'Окна фоновых задач',
      'trigger.hint': 'Открывать фоновые задачи в отдельных окнах',
      'menu.title': 'Фоновые задачи',
      'menu.caption': 'Откройте фоновую задачу в отдельном плавающем окне.',
      'menu.settled': 'Завершённые ({count})',
      'menu.empty': 'Фоновых задач пока нет',
      'menu.emptyHint': 'Задачи, запущенные из этого чата, появятся здесь.',
      'menu.truncated': 'Показаны {shown} новых задач из {total}.',
      'action.open': 'Открыть в окне',
      'action.close': 'Закрыть окно',
      'action.openAll': 'Открыть все ({count})',
      'action.closeAll': 'Закрыть все ({count})',
      'action.maximize': 'Развернуть окно',
      'action.restore': 'Вернуть размер окна',
      'window.title': 'Фоновая задача',
      'window.resize': 'Изменить размер окна',
      'state.waiting': 'Ожидание вывода…',
      'state.gap': 'Более ранний вывод был потерян до этой точки.',
      'state.unlisted': 'Задача больше недоступна',
      'state.unlistedHint': 'Фоновая задача существует только во время запуска, поэтому окно закроется.',
      'status.running': 'работает',
      'status.stopping': 'останавливается',
      'status.completed': 'готово',
      'status.killed': 'остановлено',
      'status.failed': 'ошибка',
    }

    const zh = {
      'trigger.aria': '后台任务窗口',
      'trigger.hint': '在独立窗口中打开后台任务',
      'menu.title': '后台任务',
      'menu.caption': '在独立浮动窗口中打开后台任务。',
      'menu.settled': '已结束（{count}）',
      'menu.empty': '还没有后台任务',
      'menu.emptyHint': '从此对话启动的任务会显示在这里。',
      'menu.truncated': '显示最新的 {shown} 个任务（共 {total} 个）。',
      'action.open': '在窗口中打开',
      'action.close': '关闭窗口',
      'action.openAll': '全部打开（{count}）',
      'action.closeAll': '全部关闭（{count}）',
      'action.maximize': '最大化窗口',
      'action.restore': '恢复窗口大小',
      'window.title': '后台任务',
      'window.resize': '调整窗口大小',
      'state.waiting': '等待输出…',
      'state.gap': '此前的输出已丢失。',
      'state.unlisted': '此任务已不存在',
      'state.unlistedHint': '后台任务只在运行期间存在，因此该窗口将关闭。',
      'status.running': '运行中',
      'status.stopping': '停止中',
      'status.completed': '完成',
      'status.killed': '已停止',
      'status.failed': '失败',
    }

    // --------------------------------------------------------------- styles

    const CSS = `
.dbc-trigger{position:relative;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dbc-trigger:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dbc-trigger[data-open]{background:var(--dsw-alias-button-ghost-active-fill);color:var(--dsw-alias-label-primary)}
.dbc-trigger:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dbc-glyph{display:block;width:16px;height:16px}
.dbc-badge{position:absolute;top:0;right:0;min-width:14px;height:14px;padding:0 3px;box-sizing:border-box;border-radius:7px;background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-label-on-color);font-size:10px;font-weight:600;line-height:14px;text-align:center;font-variant-numeric:tabular-nums}
.dbc-menu{position:fixed;z-index:1100;box-sizing:border-box;display:flex;flex-direction:column;max-height:min(60vh,520px);max-width:calc(100vw - 16px);padding:6px;overflow:hidden;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-specific-menu);color:var(--dsw-alias-label-primary);box-shadow:0 12px 32px var(--dsw-alias-bg-mask-1),0 2px 8px var(--dsw-alias-bg-mask-2);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);font-size:13px}
.dbc-menu-head{flex:none;padding:6px 8px 4px}
.dbc-menu-title{font-size:13px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-primary)}
.dbc-menu-caption{margin-top:2px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
.dbc-menu-body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}
.dbc-spacer{flex:1;min-width:8px}
.dbc-row{box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;max-width:100%;padding:7px 8px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.dbc-row:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dbc-row:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
.dbc-row-main{flex:1;min-width:0}
.dbc-row-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary)}
.dbc-row-sub{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
.dbc-row-mark{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;color:var(--dsw-alias-label-tertiary)}
.dbc-row[data-open] .dbc-row-mark{color:var(--dsw-alias-state-business-primary)}
.dbc-group{display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;margin-top:2px;padding:6px 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;line-height:16px;text-align:left;cursor:pointer}
.dbc-group:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.dbc-group:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:-2px}
.dbc-group-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dbc-caret{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;color:var(--dsw-alias-label-tertiary);transition:transform var(--ds-transition-duration-fast) var(--ds-ease-in-out)}
.dbc-caret[data-open]{transform:rotate(90deg)}
.dbc-row[data-settled]{opacity:.9}
.dbc-menu-foot{display:flex;flex:none;gap:4px;margin-top:4px;padding:6px 4px 2px;border-top:1px solid var(--dsw-alias-border-l1)}
.dbc-foot{padding:5px 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:16px;cursor:pointer}
.dbc-foot:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dbc-foot:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dbc-note{padding:6px 8px 8px;font-size:11px;line-height:15px;color:var(--dsw-alias-state-warn-label)}
.dbc-empty{padding:10px 8px 12px;font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary)}
.dbc-empty strong{display:block;margin-bottom:2px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.dbc-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}
.dbc-dot[data-status=running],.dbc-dot[data-status=stopping]{background:var(--dsw-alias-state-success-primary)}
.dbc-dot[data-status=failed]{background:var(--dsw-alias-state-error-primary)}
.dbc-layer{position:absolute;inset:0;pointer-events:none}
.dbc-window{position:absolute;display:flex;flex-direction:column;box-sizing:border-box;min-width:280px;min-height:180px;overflow:hidden;pointer-events:auto;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-base);box-shadow:0 24px 64px var(--dsw-alias-bg-mask-1),0 4px 16px var(--dsw-alias-bg-mask-2)}
.dbc-window[data-maximized]{border-radius:12px}
.dbc-titlebar{display:flex;flex:none;align-items:center;gap:8px;height:36px;padding:0 4px 0 10px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);cursor:grab;user-select:none;touch-action:none}
.dbc-titlebar:active{cursor:grabbing}
.dbc-window[data-maximized] .dbc-titlebar,.dbc-window[data-maximized] .dbc-titlebar:active{cursor:default}
.dbc-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary);font-family:var(--dsh-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)}
.dbc-win-btn{display:inline-flex;flex:none;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dbc-win-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dbc-win-btn:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}
.dbc-meta{display:flex;flex:none;align-items:center;gap:8px;min-height:24px;padding:2px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden}
.dbc-meta-strong{min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-secondary)}
.dbc-meta-tail{min-width:0;overflow:hidden;text-overflow:ellipsis}
.dbc-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:8px 10px 10px}
.dbc-pre{margin:0;color:var(--dsw-alias-label-primary);font-family:var(--dsh-font-family-code,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12px;line-height:17px;white-space:pre-wrap;word-break:break-word;tab-size:4}
.dbc-resize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;touch-action:none}
.dbc-resize::after{content:'';position:absolute;right:4px;bottom:4px;width:7px;height:7px;border-right:1.5px solid var(--dsw-alias-label-dimmed);border-bottom:1.5px solid var(--dsw-alias-label-dimmed);border-radius:0 0 2px 0}
`

    /** Mount the stylesheet once for any number of entries. */
    function ensureStyles() {
      if (typeof document === 'undefined') return null
      if (document.querySelector(`style[data-plugin-css="${STYLE_KEY}"]`) !== null) return null
      const tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-plugin-background-console'
      tag.dataset.pluginCss = STYLE_KEY
      tag.textContent = CSS
      document.head.appendChild(tag)
      return tag
    }

    // -------------------------------------------------------------- helpers

    function clamp(value, low, high) {
      return Math.min(Math.max(value, low), Math.max(low, high))
    }

    /** Compact byte size for a job's retained output. */
    function formatBytes(bytes) {
      const value = Number(bytes) || 0
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10240 ? 1 : 0)} KB`
      return `${(value / (1024 * 1024)).toFixed(1)} MB`
    }

    /** Short elapsed form: 8s, 1m 04s, 1h 02m. */
    function formatElapsed(ms) {
      const total = Math.max(0, Math.round((Number(ms) || 0) / 1000))
      if (total < 60) return `${total}s`
      const minutes = Math.floor(total / 60)
      const seconds = total % 60
      if (minutes < 60) return `${minutes}m ${String(seconds).padStart(2, '0')}s`
      const hours = Math.floor(minutes / 60)
      return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`
    }

    function isLive(status) {
      return status === 'running' || status === 'stopping'
    }

    /**
     * The Session the main view shows: exactly one row keeps a main-view
     * reference. Windows belong to that chat, so switching chats swaps the
     * visible layout.
     */
    function currentChatId(byId) {
      if (byId === undefined || byId === null) return undefined
      for (const id of Object.keys(byId)) {
        const row = byId[id]
        if (row !== undefined && row !== null && (row.retainedBy?.mainView ?? 0) > 0) return id
      }
      return undefined
    }

    // ----------------------------------------------------------- persistence

    const LAYOUT_KEY = 'dsh-plugin-background-console/layout/v1'

    /** Durable layout facts of one window (the job stream is re-opened). */
    function persistedWindows(windows) {
      return windows.map(win => ({
        sessionId: win.sessionId,
        jobId: win.jobId,
        label: win.label,
        kind: win.kind,
        x: win.x,
        y: win.y,
        width: win.width,
        height: win.height,
        maximized: win.maximized === true,
        z: win.z,
      }))
    }

    function readPersistedWindows() {
      try {
        const raw = window.localStorage.getItem(LAYOUT_KEY)
        if (raw === null) return []
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        return parsed.filter(entry => entry !== null && typeof entry === 'object'
          && typeof entry.sessionId === 'string'
          && typeof entry.jobId === 'string'
          && Number.isFinite(entry.x) && Number.isFinite(entry.y)
          && Number.isFinite(entry.width) && Number.isFinite(entry.height))
      } catch (_unavailable) {
        return []
      }
    }

    function savePersistedWindows(windows) {
      try {
        window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(persistedWindows(windows)))
      } catch (_unavailable) {
        // Storage full or disabled: the layout simply stays session-local.
      }
    }

    /** Re-open the persisted layout; job streams start again when a frame mounts. */
    function restoreWindows() {
      const windows = readPersistedWindows().map((entry, index) => ({
        id: `${entry.jobId}#${index + 1}`,
        jobId: entry.jobId,
        sessionId: entry.sessionId,
        label: typeof entry.label === 'string' ? entry.label : '',
        kind: typeof entry.kind === 'string' ? entry.kind : '',
        x: entry.x,
        y: entry.y,
        width: entry.width,
        height: entry.height,
        maximized: entry.maximized === true,
        z: Number.isFinite(entry.z) ? entry.z : 41 + index,
        // Restored windows check the roster before they keep their place.
        restored: true,
      }))
      return {
        windows,
        seq: windows.length,
        topZ: windows.reduce((max, win) => Math.max(max, win.z), 40),
      }
    }

    // ---------------------------------------------------------------- store

    /** Open background-job windows, grouped by the chat that owns them. */
    function createWindowsStore(initial) {
      let snapshot = initial ?? { windows: [], seq: 0, topZ: 40 }
      let saveTimer
      const listeners = new Set()
      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        set(next) {
          if (next === snapshot) return
          snapshot = next
          for (const listener of Array.from(listeners)) listener()
          if (saveTimer !== undefined) clearTimeout(saveTimer)
          saveTimer = setTimeout(() => { savePersistedWindows(snapshot.windows) }, 250)
        },
      }
    }

    /**
     * Window operations shared by the trigger and the layer.
     * @param {{getSnapshot: () => any, set: (next: any) => void}} store - window store.
     */
    function createApi(store) {
      const read = () => store.getSnapshot()

      const raise = (id) => {
        const state = read()
        const target = state.windows.find(win => win.id === id)
        if (target === undefined) return
        const top = state.windows.reduce((max, win) => Math.max(max, win.z), 0)
        if (target.z === top) return
        const z = state.topZ + 1
        store.set({
          ...state,
          topZ: z,
          windows: state.windows.map(win => (win.id === id ? { ...win, z } : win)),
        })
      }

      const open = (sessionId, job) => {
        const jobId = String(job.id)
        const state = read()
        const existing = state.windows.find(win => win.jobId === jobId)
        if (existing !== undefined) {
          // One window per job: opening it from another chat moves it there.
          if (existing.sessionId !== sessionId) {
            store.set({
              ...state,
              windows: state.windows.map(win => (win.id === existing.id ? { ...win, sessionId } : win)),
            })
          }
          raise(existing.id)
          return
        }
        const step = state.windows.filter(win => win.sessionId === sessionId).length % CASCADE_WRAP
        const viewportWidth = window.innerWidth
        const viewportHeight = window.innerHeight
        const margin = 8
        const width = clamp(Math.round(viewportWidth * 0.34), MIN_WIDTH, 520)
        const height = clamp(Math.round(viewportHeight * 0.6), MIN_HEIGHT, 620)
        const w = Math.min(width, Math.max(260, viewportWidth - margin * 2))
        const hgt = Math.min(height, Math.max(200, viewportHeight - margin * 2))
        const x = Math.max(margin, Math.min(viewportWidth - w - EDGE - step * CASCADE_STEP, viewportWidth - w - margin))
        const y = Math.max(margin, Math.min(EDGE + step * CASCADE_STEP, viewportHeight - hgt - margin))
        const z = state.topZ + 1
        store.set({
          windows: [...state.windows, {
            id: `${jobId}#${state.seq + 1}`,
            jobId,
            sessionId,
            label: typeof job.label === 'string' && job.label !== '' ? job.label : String(job.kind ?? ''),
            kind: typeof job.kind === 'string' ? job.kind : '',
            x,
            y,
            width: w,
            height: hgt,
            // A narrow frame leaves no room for a floating box: start maximized.
            maximized: viewportWidth < 620,
            z,
          }],
          seq: state.seq + 1,
          topZ: z,
        })
      }

      const close = (id) => {
        const state = read()
        if (state.windows.every(win => win.id !== id)) return
        store.set({ ...state, windows: state.windows.filter(win => win.id !== id) })
      }

      const closeSession = (sessionId) => {
        const state = read()
        const next = state.windows.filter(win => win.sessionId !== sessionId)
        if (next.length === state.windows.length) return
        store.set({ ...state, windows: next })
      }

      const closeAll = () => {
        const state = read()
        if (state.windows.length === 0) return
        store.set({ ...state, windows: [] })
      }

      const toggle = (sessionId, job) => {
        const jobId = String(job.id)
        const existing = read().windows.find(win => win.jobId === jobId)
        if (existing !== undefined) close(existing.id)
        else open(sessionId, job)
      }

      const toggleMaximize = (id) => {
        const state = read()
        const target = state.windows.find(win => win.id === id)
        if (target === undefined) return
        const z = target.maximized === true ? target.z : state.topZ + 1
        store.set({
          ...state,
          topZ: z,
          windows: state.windows.map(win => (win.id === id
            ? { ...win, maximized: win.maximized !== true, z }
            : win)),
        })
      }

      const remember = (id, frame) => {
        const state = read()
        if (state.windows.every(win => win.id !== id)) return
        store.set({
          ...state,
          windows: state.windows.map(win => (win.id === id ? { ...win, ...frame } : win)),
        })
      }

      return { open, close, closeAll, closeSession, toggle, toggleMaximize, remember, raise }
    }

    // ---------------------------------------------------------------- icons

    function IconTerminal() {
      return h('svg', {
        className: 'dbc-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('rect', { x: 1.8, y: 2.6, width: 12.4, height: 10.8, rx: 2 }),
        h('path', { d: 'M4.6 6.2 6.6 8l-2 1.8M8.2 10.1h3.2' }),
      )
    }

    function IconClose() {
      return h('svg', {
        className: 'dbc-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8' }),
      )
    }

    function IconMaximize() {
      return h('svg', {
        className: 'dbc-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M6.2 3.4H3.4v2.8M9.8 12.6h2.8V9.8' }),
      )
    }

    function IconRestore() {
      return h('svg', {
        className: 'dbc-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M3.4 6h2.6V3.4M12.6 10H10v2.6' }),
      )
    }

    function IconPlus() {
      return h('svg', {
        className: 'dbc-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'M8 3.4v9.2M3.4 8h9.2' }),
      )
    }

    function IconCheck() {
      return h('svg', {
        className: 'dbc-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'm3.4 8.4 3.1 3.1 6.1-6.9' }),
      )
    }

    function IconChevron() {
      return h('svg', {
        className: 'dbc-glyph', viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
        h('path', { d: 'm6 3.6 4.4 4.4L6 12.4' }),
      )
    }

    // ------------------------------------------------------------ one window

    /** Keep one broken output panel from taking the whole layer down. */
    class BodyBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      render() {
        if (this.state.error !== null) {
          return h('div', { className: 'dbc-note' }, String(this.state.error?.message ?? this.state.error))
        }
        return this.props.children
      }
    }

    /** One job's streamed output, following the tail while it grows. */
    function JobBody(props) {
      const { jobs, sessionId, jobId, t } = props
      const snapshot = useSyncExternalStore(
        useCallback(callback => jobs.state.subscribe(callback), [jobs]),
        useCallback(() => jobs.state.getSnapshot(), [jobs]),
      )
      const scrollerRef = useRef(null)
      const stick = useRef(true)
      // A restored window may name a job the roster no longer lists: keep the
      // roster open, but do not open an observation stream for it.
      const listed = (snapshot.rows[sessionId] ?? EMPTY_ROWS).some(row => String(row.id) === jobId)

      useEffect(() => {
        const stopRows = jobs.watchRows(sessionId)
        const stopJob = listed ? jobs.observe(sessionId, jobId) : undefined
        return () => {
          if (stopJob !== undefined) stopJob()
          stopRows()
        }
      }, [jobs, sessionId, jobId, listed])

      const entry = snapshot.observed[jobId]

      const onScroll = (event) => {
        const element = event.currentTarget
        stick.current = element.scrollHeight - element.scrollTop - element.clientHeight < 32
      }
      useEffect(() => {
        const element = scrollerRef.current
        if (element !== null && stick.current) element.scrollTop = element.scrollHeight
      })

      return h('div', { className: 'dbc-body', ref: scrollerRef, onScroll },
        entry !== undefined && entry.gapBefore === true ? h('div', { className: 'dbc-note' }, t('state.gap')) : null,
        entry !== undefined && entry.error !== undefined ? h('div', { className: 'dbc-note' }, String(entry.error)) : null,
        entry === undefined || entry.text === ''
          ? h('div', { className: 'dbc-empty' }, entry !== undefined && entry.streaming === true ? t('state.waiting') : '—')
          : h('pre', { className: 'dbc-pre' }, entry.text))
    }

    /** One floating window: title bar, meta line, output, drag and resize. */
    function JobWindow(props) {
      const { win, api, jobs, t } = props
      const rootRef = useRef(null)
      const box = useRef({ x: win.x, y: win.y, w: win.width, h: win.height })
      const gesture = useRef(null)
      const maximized = win.maximized === true
      const snapshot = useSyncExternalStore(
        useCallback(callback => jobs.state.subscribe(callback), [jobs]),
        useCallback(() => jobs.state.getSnapshot(), [jobs]),
      )
      const job = (snapshot.rows[win.sessionId] ?? EMPTY_ROWS).find(row => String(row.id) === win.jobId)
      const label = job === undefined ? win.label : (job.label === '' ? job.kind : job.label)
      const status = job === undefined ? null : job.status
      const now = useNow(status !== null && isLive(status))

      // A restored window may name a job that no longer exists (a background job
      // lives only for its run). Once the roster has had time to arrive without
      // it, drop the window instead of leaving a dead frame in the layout.
      useEffect(() => {
        if (win.restored !== true || job !== undefined) return undefined
        const timer = setTimeout(() => { api.close(win.id) }, 4000)
        return () => { clearTimeout(timer) }
      }, [win.restored, job, api, win.id])

      useEffect(() => {
        const fit = () => {
          const root = rootRef.current
          if (root === null || maximized) return
          const viewportWidth = window.innerWidth
          const viewportHeight = window.innerHeight
          const w = Math.min(box.current.w, Math.max(260, viewportWidth - 16))
          const hgt = Math.min(box.current.h, Math.max(180, viewportHeight - 16))
          const x = clamp(box.current.x, 8 - w + 140, Math.max(8, viewportWidth - 140))
          const y = clamp(box.current.y, 0, Math.max(0, viewportHeight - 44))
          box.current = { x, y, w, h: hgt }
          root.style.left = `${x}px`
          root.style.top = `${y}px`
          root.style.width = `${w}px`
          root.style.height = `${hgt}px`
        }
        fit()
        window.addEventListener('resize', fit)
        return () => window.removeEventListener('resize', fit)
      }, [maximized])

      const fromControl = event => {
        const target = event.target
        return target !== null && typeof target.closest === 'function' && target.closest('button') !== null
      }

      const beginGesture = (kind, event) => {
        if (event.button !== 0) return
        // Capturing here would retarget the click away from a title-bar control.
        if (fromControl(event)) return
        if (maximized) return
        if (rootRef.current === null) return
        event.currentTarget.setPointerCapture(event.pointerId)
        gesture.current = {
          kind,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          box: { ...box.current },
        }
        api.raise(win.id)
      }

      const moveGesture = (event) => {
        const active = gesture.current
        if (active === null || active.pointerId !== event.pointerId) return
        const root = rootRef.current
        if (root === null) return
        const dx = event.clientX - active.startX
        const dy = event.clientY - active.startY
        const viewportWidth = window.innerWidth
        const viewportHeight = window.innerHeight
        if (active.kind === 'move') {
          const x = clamp(active.box.x + dx, -active.box.w + 140, viewportWidth - 140)
          const y = clamp(active.box.y + dy, 0, Math.max(0, viewportHeight - 44))
          box.current.x = x
          box.current.y = y
          root.style.left = `${x}px`
          root.style.top = `${y}px`
          return
        }
        const w = clamp(active.box.w + dx, MIN_WIDTH, viewportWidth - box.current.x - 8)
        const hgt = clamp(active.box.h + dy, MIN_HEIGHT, viewportHeight - box.current.y - 8)
        box.current.w = w
        box.current.h = hgt
        root.style.width = `${w}px`
        root.style.height = `${hgt}px`
      }

      const endGesture = (event) => {
        const active = gesture.current
        if (active === null || active.pointerId !== event.pointerId) return
        gesture.current = null
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId)
        }
        api.remember(win.id, { x: box.current.x, y: box.current.y, width: box.current.w, height: box.current.h })
      }

      const meta = []
      if (status !== null) meta.push(t(`status.${status}`))
      if (job !== undefined) meta.push(formatElapsed((job.finishedAt ?? now) - job.startedAt))
      if (job !== undefined && job.output !== undefined) meta.push(formatBytes(job.output.total))
      if (job !== undefined && typeof job.detail === 'string' && job.detail !== '') meta.push(job.detail)

      return h('div', {
        ref: rootRef,
        className: 'dbc-window',
        role: 'dialog',
        'aria-label': label,
        'data-job-window': win.jobId,
        'data-maximized': maximized ? '' : undefined,
        style: maximized
          ? { left: 8, top: 8, width: 'calc(100% - 16px)', height: 'calc(100% - 16px)', zIndex: win.z }
          : {
            left: box.current.x,
            top: box.current.y,
            width: box.current.w,
            height: box.current.h,
            zIndex: win.z,
          },
        onPointerDown: () => { api.raise(win.id) },
      },
        h('div', {
          className: 'dbc-titlebar',
          onPointerDown: event => beginGesture('move', event),
          onPointerMove: moveGesture,
          onPointerUp: endGesture,
          onPointerCancel: endGesture,
          onDoubleClick: (event) => {
            if (fromControl(event)) return
            api.toggleMaximize(win.id)
          },
        },
          h('span', { className: 'dbc-dot', 'data-status': status ?? 'idle' }),
          h('div', { className: 'dbc-title', title: label }, label === '' ? t('window.title') : label),
          h('button', {
            type: 'button',
            className: 'dbc-win-btn',
            title: maximized ? t('action.restore') : t('action.maximize'),
            'aria-label': maximized ? t('action.restore') : t('action.maximize'),
            onClick: () => { api.toggleMaximize(win.id) },
          }, h(maximized ? IconRestore : IconMaximize)),
          h('button', {
            type: 'button',
            className: 'dbc-win-btn',
            title: t('action.close'),
            'aria-label': t('action.close'),
            onClick: () => { api.close(win.id) },
          }, h(IconClose))),
        h('div', { className: 'dbc-meta' },
          h('span', { className: 'dbc-meta-strong' }, meta.join(' · ')),
          h('span', { className: 'dbc-spacer' })),
        job === undefined
          ? h('div', { className: 'dbc-body' },
            h('div', { className: 'dbc-empty' },
              h('strong', null, t('state.unlisted')),
              t('state.unlistedHint')))
          : h(BodyBoundary, null, h(JobBody, { jobs, sessionId: win.sessionId, jobId: win.jobId, t })),
        maximized ? null : h('div', {
          className: 'dbc-resize',
          role: 'presentation',
          title: t('window.resize'),
          onPointerDown: event => beginGesture('resize', event),
          onPointerMove: moveGesture,
          onPointerUp: endGesture,
          onPointerCancel: endGesture,
        }))
    }

    /** Re-render once a second while a job is live, for the duration readout. */
    function useNow(active) {
      const [now, setNow] = useState(() => Date.now())
      useEffect(() => {
        if (!active) return undefined
        const timer = setInterval(() => { setNow(Date.now()) }, 1000)
        return () => { clearInterval(timer) }
      }, [active])
      return now
    }

    /** The overlay entry: one frame per open job of the chat in the main view. */
    function WindowsLayer(props) {
      const { api, jobs, t, useWindows, useSessions } = props
      const windows = useWindows(state => state.windows)
      const chatId = useSessions(state => currentChatId(state.byId))
      const visible = useMemo(
        () => windows.filter(win => win.sessionId === chatId),
        [windows, chatId],
      )
      if (visible.length === 0) return null
      return h('div', { className: 'dbc-layer', style: { pointerEvents: 'none' } },
        visible.map(win => h(JobWindow, { key: win.id, win, api, jobs, t })))
    }

    // ------------------------------------------------------- header control

    /** Header trigger: the chat's background jobs, one window each. */
    function JobsAction(props) {
      const { sessionId, t, jobs, api, useWindows, useSessions } = props
      const windows = useWindows(state => state.windows)
      const summary = useSessions(state => (sessionId === undefined ? undefined : state.byId[sessionId]))
      const snapshot = useSyncExternalStore(
        useCallback(callback => jobs.state.subscribe(callback), [jobs]),
        useCallback(() => jobs.state.getSnapshot(), [jobs]),
      )
      const [open, setOpen] = useState(false)
      const [showSettled, setShowSettled] = useState(false)
      const [anchor, setAnchor] = useState(null)
      const triggerRef = useRef(null)
      const menuRef = useRef(null)
      const triggerRect = useRef(null)

      useEffect(() => jobs.watchRows(sessionId), [jobs, sessionId])

      const rows = useMemo(() => {
        const listed = snapshot.rows[sessionId] ?? EMPTY_ROWS
        return [...listed].sort((left, right) => right.startedAt - left.startedAt)
      }, [snapshot, sessionId])

      const running = rows.filter(job => isLive(job.status)).length
      const listed = rows.slice(0, MAX_LISTED)
      // Settled jobs fold behind one disclosure; only live work stays unfolded.
      const activeRows = listed.filter(job => isLive(job.status))
      const settledRows = listed.filter(job => !isLive(job.status))
      const shownRows = showSettled ? [...activeRows, ...settledRows] : activeRows
      // The menu is this chat's layout: rows reflect windows of this chat only.
      const chatWindows = windows.filter(win => win.sessionId === sessionId)
      const openIds = new Set(chatWindows.map(win => win.jobId))
      const openCount = rows.filter(job => openIds.has(String(job.id))).length
      const closedRows = shownRows.filter(job => !openIds.has(String(job.id)))
      const now = useNow(rows.some(job => isLive(job.status)))

      const closeMenu = useCallback((restoreFocus) => {
        setOpen(false)
        setShowSettled(false)
        if (restoreFocus === true && triggerRef.current !== null) triggerRef.current.focus()
      }, [])

      const toggleMenu = () => {
        if (open) {
          closeMenu(true)
          return
        }
        const rect = triggerRef.current === null ? null : triggerRef.current.getBoundingClientRect()
        triggerRect.current = rect
        const viewportWidth = window.innerWidth
        const viewportHeight = window.innerHeight
        const width = Math.min(MENU_WIDTH, Math.max(220, viewportWidth - 16))
        if (rect === null) {
          setAnchor({ left: 12, top: 60, width })
        } else {
          const left = clamp(rect.right - width, 8, Math.max(8, viewportWidth - width - 8))
          const flip = viewportHeight - rect.bottom < 280 && rect.top > 320
          setAnchor(flip
            ? { left, bottom: viewportHeight - rect.top + 6, width }
            : { left, top: rect.bottom + 6, width })
        }
        setOpen(true)
      }

      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          if (menuRef.current !== null && menuRef.current.contains(event.target)) return
          if (triggerRef.current !== null && triggerRef.current.contains(event.target)) return
          closeMenu(false)
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') closeMenu(true)
        }
        // Scrolling inside the list must not dismiss it, and neither must the
        // transcript scrolling under a streaming answer: the menu hangs off the
        // header trigger, which does not move. Only a scroll that actually
        // moves the trigger detaches the menu.
        const onScroll = (event) => {
          const menu = menuRef.current
          if (menu !== null && event.target !== null && typeof menu.contains === 'function'
            && menu.contains(event.target)) return
          const origin = triggerRect.current
          const trigger = triggerRef.current
          if (origin !== null && trigger !== null) {
            const rect = trigger.getBoundingClientRect()
            if (Math.abs(rect.top - origin.top) < 6 && Math.abs(rect.left - origin.left) < 6) return
          }
          closeMenu(false)
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown)
        window.addEventListener('resize', onScroll)
        document.addEventListener('scroll', onScroll, true)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown)
          window.removeEventListener('resize', onScroll)
          document.removeEventListener('scroll', onScroll, true)
        }
      }, [open, closeMenu])

      const menu = open && anchor !== null
        ? createPortal(h('div', {
          ref: menuRef,
          className: 'dbc-menu',
          role: 'menu',
          'aria-label': t('menu.title'),
          style: {
            left: anchor.left,
            width: anchor.width,
            ...(anchor.top === undefined ? {} : { top: anchor.top }),
            ...(anchor.bottom === undefined ? {} : { bottom: anchor.bottom }),
          },
        },
          h('div', { className: 'dbc-menu-head' },
            h('div', { className: 'dbc-menu-title' }, t('menu.title')),
            h('div', { className: 'dbc-menu-caption' }, t('menu.caption'))),
          h('div', { className: 'dbc-menu-body' },
            shownRows.map(job => {
              const jobId = String(job.id)
              const isOpen = openIds.has(jobId)
              const parts = [t(`status.${job.status}`), formatElapsed((job.finishedAt ?? now) - job.startedAt)]
              if (job.output !== undefined) parts.push(formatBytes(job.output.total))
              return h('button', {
                key: jobId,
                type: 'button',
                role: 'menuitemcheckbox',
                'aria-checked': isOpen,
                className: 'dbc-row',
                'data-open': isOpen ? '' : undefined,
                title: isOpen ? t('action.close') : t('action.open'),
                onClick: () => { api.toggle(sessionId, job) },
              },
                h('span', { className: 'dbc-dot', 'data-status': job.status }),
                h('span', { className: 'dbc-row-main' },
                  h('span', { className: 'dbc-row-title' }, job.label === '' ? job.kind : job.label),
                  h('span', { className: 'dbc-row-sub' }, parts.join(' · '))),
                h('span', { className: 'dbc-row-mark' }, h(isOpen ? IconCheck : IconPlus)))
            }),
            settledRows.length > 0
              ? h('button', {
                type: 'button',
                className: 'dbc-group',
                'aria-expanded': showSettled,
                onClick: () => { setShowSettled(value => !value) },
              },
                h('span', { className: 'dbc-group-label' }, t('menu.settled', { count: settledRows.length })),
                h('span', { className: 'dbc-caret', 'data-open': showSettled ? '' : undefined }, h(IconChevron)))
              : null,
            showSettled
              ? settledRows.map(job => {
                const jobId = String(job.id)
                const isOpen = openIds.has(jobId)
                const parts = [t(`status.${job.status}`), formatElapsed((job.finishedAt ?? now) - job.startedAt)]
                if (job.output !== undefined) parts.push(formatBytes(job.output.total))
                return h('button', {
                  key: jobId,
                  type: 'button',
                  role: 'menuitemcheckbox',
                  'aria-checked': isOpen,
                  className: 'dbc-row',
                  'data-open': isOpen ? '' : undefined,
                  'data-settled': '',
                  title: isOpen ? t('action.close') : t('action.open'),
                  onClick: () => { api.toggle(sessionId, job) },
                },
                  h('span', { className: 'dbc-dot', 'data-status': job.status }),
                  h('span', { className: 'dbc-row-main' },
                    h('span', { className: 'dbc-row-title' }, job.label === '' ? job.kind : job.label),
                    h('span', { className: 'dbc-row-sub' }, parts.join(' · '))),
                  h('span', { className: 'dbc-row-mark' }, h(isOpen ? IconCheck : IconPlus)))
              })
              : null,
            rows.length === 0
              ? h('div', { className: 'dbc-empty' },
                h('strong', null, t('menu.empty')),
                t('menu.emptyHint'))
              : null,
            rows.length > listed.length
              ? h('div', { className: 'dbc-note' }, t('menu.truncated', { shown: listed.length, total: rows.length }))
              : null),
          rows.length > 0
            ? h('div', { className: 'dbc-menu-foot' },
              closedRows.length > 0
                ? h('button', {
                  type: 'button',
                  className: 'dbc-foot',
                  onClick: () => { for (const job of closedRows) api.open(sessionId, job) },
                }, t('action.openAll', { count: closedRows.length }))
                : null,
              openCount > 0
                ? h('button', {
                  type: 'button',
                  className: 'dbc-foot',
                  onClick: () => { api.closeSession(sessionId) },
                }, t('action.closeAll', { count: openCount }))
                : null)
            : null),
        document.body)
        : null

      return h(Fragment, null,
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'dbc-trigger',
          'data-open': open || openCount > 0 ? '' : undefined,
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          'aria-label': t('trigger.aria'),
          title: t('trigger.hint'),
          onClick: toggleMenu,
        },
          h(IconTerminal),
          running > 0 ? h('span', { className: 'dbc-badge' }, running > 9 ? '9+' : String(running)) : null),
        menu)
    }

    // ------------------------------------------------------------------ plugin

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const tag = ensureStyles()
          return () => {
            tag?.remove()
          }
        }, 'background-console: styles')
        ctx.effect(() => ctx.locale.register(NS, { en, ru, zh }), 'background-console: dictionaries')

        const store = createWindowsStore(restoreWindows())
        const api = createApi(store)

        // Without the Client jobs service there is nothing to show: stay
        // inactive instead of registering a dead control.
        ctx.inject(['jobs'], (scope) => {
          const jobs = scope.jobs
          scope.slots.inject('conversation.session.header.actions', () => scope.slots.register({
            name: 'conversation.session.header.actions',
            id: 'background-console',
            order: 14,
            locale: NS,
            inject: () => ({ jobs, api, hooks: { windows: store } }),
          }, JobsAction))

          scope.slots.inject('shell.overlay', () => scope.slots.register({
            name: 'shell.overlay',
            id: 'background-console',
            order: 41,
            locale: NS,
            inject: () => ({ jobs, api, hooks: { windows: store } }),
          }, WindowsLayer))
        })
      },
    }
  },
})
