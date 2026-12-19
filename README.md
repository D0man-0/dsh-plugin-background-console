<div align="center">

<img src="icon.svg" alt="" width="72" height="72" />

# Background job windows

One floating window per background job, opened from the chat header: the same
interaction as the subagent windows, applied to background work.

[![CI](https://github.com/D0man-0/dsh-plugin-background-console/actions/workflows/ci.yml/badge.svg)](https://github.com/D0man-0/dsh-plugin-background-console/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![DSH 0.2.2-rc.5+](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-4f46e5)

[Features](#features) • [Install](#install) • [Usage](#usage) • [Limits](#limits) • [Русский](#русский) • [Development](#development)

</div>

A DeepSeek Harness (DSH) Web GUI plugin that opens every background job of a chat
in its own in-app window with the full streamed output.

## Features

- **One window per job** — each background job of the chat gets its own window
  with the job's streamed output.
- **Follows the tail** — the window sticks to the bottom while output arrives;
  scroll up to read history and it stops following until you return to the bottom.
- **Live meta line** — status, elapsed time, output size, and terminal detail
  (exit code, cancellation reason) above the output.
- **Per-chat layout** — window positions and sizes are stored in local storage and
  restored after a reload or restart.
- **Floating frames** — drag by the title bar, resize from the corner, maximize
  (button or double-click), close.

## Requirements

- DeepSeek Harness 0.2.2-rc.5 or newer with the Web GUI (the Desktop app or
  `dsh web`).
- Node.js 20+ for the test suite only; the plugin is a plain browser bundle with
  no dependencies and no build step.

## Install

In DSH open **Plugins → Add plugin**, paste the repository link, and press
**Install**:

```
https://github.com/D0man-0/dsh-plugin-background-console
```

When the install finishes, choose **Enable now** (or keep **Background job
windows** switched on in **Plugins**). Append `#v1.0.0` to pin the release, or
`#<full commit>` to pin a commit — a commit pin is what lets the plugin manager
offer updates later.

From a clone, give the folder that contains `package.json` to **Plugins → Add
plugin** instead of the link.

## Usage

1. Open the chat that started the background work.
2. Press the **terminal button** in the chat header, after the subagent buttons.
   Its badge counts live jobs (running or stopping).
3. Pick a job in the menu. It opens in its own window; pick it again to close it.

The menu lists the chat's background jobs newest first — at most the 20 newest,
with a note when the list is cut — each with its status, duration, and retained
output size. Running and stopping jobs stay unfolded; completed, killed, and
failed ones fold behind one **Finished (N)** disclosure. The footer opens every
remaining visible job or closes all windows of this chat.

A window streams its job's output, shows **Waiting for output…** until the first
bytes arrive, and notes when earlier output was dropped before the retained tail.
Its title bar works like the subagent windows: drag to move, resize from the
bottom-right corner, maximize with the first button (or double-click the title),
close with the cross.

### Per-chat layouts

Every job window belongs to the chat whose job it shows. Switching the main view
to another chat hides the previous chat's windows and shows the new chat's;
returning restores them in place. The layout (which jobs are open, position, size,
maximized state) lives in the browser's local storage, so it survives a reload and
an app restart; the output stream is re-opened from the Host when a window
returns.

> [!NOTE]
> A background job lives only for its run. A restored window whose job is no
> longer listed shows **This job is no longer available** and closes itself after
> a few seconds instead of leaving a dead frame in the layout.

## Limits

> [!IMPORTANT]
> These are in-app windows, not operating-system windows. They float over the app
> and stay inside the application frame, so they cannot be moved to a second
> monitor: the Web UI has no per-chat window, and the Desktop shell sends
> `window.open` to the system browser instead of opening an in-app popup.

- Output is the client observation tail (the newest ~128 KB per job, the same
  bound the built-in task list uses); earlier bytes are reported as dropped.
- The menu lists at most the 20 newest jobs of the chat.
- Windows of chats other than the one in the main view are hidden and stop
  observing until you return to their chat.

## Turn it off

Disable **Background job windows** on the **Plugins** page in the sidebar. The
header button and every window disappear; the built-in background-task list is
unaffected.

---

## Русский

Плагин для веб-интерфейса DeepSeek Harness: одна фоновая задача — одно
плавающее окно с её полным выводом.

### Установка

В DSH откройте «Плагины» → «Добавить плагин», вставьте
`https://github.com/D0man-0/dsh-plugin-background-console` (или укажите путь к
папке клона с `package.json`) и подтвердите установку; затем включите
**Окна фоновых задач**.

### Использование

1. Откройте чат, из которого запущена фоновая работа.
2. Нажмите кнопку с терминалом в заголовке чата (после кнопок субагентов).
   Счётчик на кнопке показывает число живых задач (выполняются или
   останавливаются).
3. Выберите задачу в меню — она откроется в своём окне; повторный выбор закроет
   окно.

В меню — фоновые задачи чата, новые сверху (не более 20 последних, с пометкой,
если список урезан), со статусом, длительностью и объёмом сохранённого вывода.
Выполняющиеся и останавливающиеся задачи видны сразу; завершённые, остановленные
и упавшие сворачиваются под пункт «Завершённые (N)». Внизу — «Открыть все» для
оставшихся видимых задач и «Закрыть все» для окон этого чата.

Окно стримит вывод задачи, показывает «Ожидание вывода…», пока не пришли первые
байты, и отмечает, если более ранний вывод потерян до сохранённого хвоста.
Заголовок окна: перетаскивание, изменение размера за правый нижний угол,
разворот (кнопкой или двойным кликом) и закрытие.

### Раскладка по чатам

У каждого окна свой чат-владелец: при переходе в другой чат окна предыдущего
скрываются, при возврате появляются на прежних местах. Раскладка (какие задачи
открыты, положение, размер, развёрнутость) хранится в локальном хранилище
браузера и переживает перезагрузку и перезапуск; поток вывода заново открывается
с хоста, когда окно возвращается. Если задача больше не существует, окно
показывает «Задача больше недоступна» и само закрывается через несколько секунд.

### Ограничения

> [!IMPORTANT]
> Это окна **внутри приложения**, а не окна ОС: они плавают поверх интерфейса и
> не выносятся на второй монитор.

Показывается хвост наблюдения (~128 КБ на задачу, тот же предел, что у
встроенного списка задач); в меню не более 20 новых задач; скрытые окна других
чатов не обновляются, пока вы не вернётесь в их чат.

## Development

```sh
npm test        # smoke test in a VM, no browser needed
npm run check   # syntax check + smoke test
```

`tests/client.mjs` loads the browser bundle in a VM with fake React, Client
context, and job/session services and checks slot registrations, dictionary parity,
and window/layout behaviour. CI runs the same checks on Node 20, 22, and 24.

## Feedback

Found a bug or have an idea? Open an issue at
[github.com/D0man-0/dsh-plugin-background-console/issues](https://github.com/D0man-0/dsh-plugin-background-console/issues).
