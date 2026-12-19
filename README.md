# Background job windows

[![CI](https://github.com/OWNER/dsh-plugin-background-console/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/dsh-plugin-background-console/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![DSH 0.2.2-rc.5+](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-4f46e5)

One floating window per background job, opened from the chat header: the same
interaction as the subagent windows, applied to background work.

## Requirements

- DeepSeek Harness 0.2.2-rc.5 with the Web GUI (the Desktop app or `dsh web`).
- Node.js 20+ only for the optional smoke test; the plugin itself has no
  dependencies and no build step.

## Install

Requires DeepSeek Harness 0.2.2-rc.5 or newer with the Web GUI. The browser
bundle is plain `client.js`; nothing is compiled and the plugin has no npm
dependencies.

**From GitHub.** In DSH open **Plugins → Add plugin**, paste the repository
link, and install:

```
https://github.com/OWNER/dsh-plugin-background-console
```

When the install finishes, choose **Enable now** (or keep **Background job windows** switched
on in **Plugins**). Append `#v1.0.0` to pin the release, or `#<full commit>` to
pin a commit — a commit pin is what lets the plugin manager offer updates later.

**From a clone.** Clone this repository and in DSH open **Plugins → Add plugin**
and give the absolute path to the folder that contains `package.json`.

## Use it

1. Open the chat that started the background work.
2. Press the **terminal button** in the chat header (after the subagent buttons).
   Its badge counts the running jobs.
3. The menu lists the chat's background jobs, newest first, each with its status,
   duration, and retained output size. Selecting a row opens that job's own
   window; selecting it again closes it. Running jobs stay unfolded; finished,
   stopped, and failed ones fold behind one **Finished (N)** disclosure so old
   runs do not bury the live work. The footer opens every remaining visible job
   (up to the 20 newest listed) or closes all windows of this chat.

Each window:

- streams that job's full output and follows the tail — scroll up to read
  history and it stops following until you return to the bottom;
- shows status, duration, output size, and the terminal detail (exit code,
  cancellation reason) in its meta line;
- keeps its own title bar: drag to move, resize from the bottom-right corner,
  maximize with the first button (or a double-click on the title), close with the
  cross.

Windows follow the chat they were opened from: navigating the main view to
another chat keeps them streaming. Windows from different chats can stay open at
the same time.

## Per-chat layouts

Every job window belongs to the chat whose jobs it shows. Switching the main
view hides the previous chat's windows and shows the new chat's ones; returning
restores them in place. The layout (which jobs are open, position, size, and
maximized state) is kept in local storage, so it survives a reload and an app
restart; the output itself is re-opened from the Host when a window returns.

A background job lives only for its run, so a restored window whose job no
longer exists shows that fact and closes itself after a few seconds instead of
leaving a dead frame in the layout.

## Limits

- Output is the client observation tail (the newest ~128 KB per job, the same
  bound the built-in task list uses); earlier bytes are reported as dropped.
- The menu lists at most the 20 newest jobs of the chat.
- These are in-app windows, not operating-system windows: they cannot be moved
  outside the application frame. The Web UI has no per-chat window and the
  Desktop shell sends `window.open` to the system browser instead of opening an
  in-app popup.
- Nothing is persisted: reloading the page closes every window.

## Turn it off

Disable **Background job windows** on the **Plugins** page in the sidebar. The header button and
every window disappear; the built-in background-task list is unaffected.

---

## Русский

Одна фоновая задача — одно плавающее окно, по той же схеме, что и окна
субагентов.

Установка: в DSH откройте «Плагины» → «Добавить плагин», вставьте
`https://github.com/OWNER/dsh-plugin-background-console` и подтвердите установку, затем включите
**Окна фоновых задач**. Вместо ссылки можно указать путь к папке клона с `package.json`.

1. Откройте чат, из которого запущена фоновая работа.
2. Нажмите кнопку с терминалом в заголовке чата (после кнопок субагентов).
   Счётчик на кнопке показывает число работающих задач.
3. В меню — фоновые задачи чата, новые сверху, со статусом, длительностью и
   объёмом сохранённого вывода. Работающие задачи видны сразу, завершённые,
   остановленные и упавшие сворачиваются под один пункт «Завершённые (N)»,
   чтобы старые прогоны не оттесняли живую работу. Выбор строки открывает окно
   этой задачи, повторный выбор закрывает. Внизу — «Открыть все» для видимых
   задач (до 20 последних из списка) и «Закрыть все» для окон этого чата.

Каждое окно:

- стримит полный вывод своей задачи и следует за хвостом (прокрутили вверх —
  перестаёт следовать, вернулись вниз — снова следует);
- показывает в строке состояния статус, длительность, объём вывода и код
  завершения;
- перетаскивается за заголовок, меняет размер за правый нижний угол,
  разворачивается первой кнопкой (или двойным кликом) и закрывается крестиком.

Окна привязаны к чату, из которого открыты: переход в другой чат не прерывает
поток. Окна разных чатов могут быть открыты одновременно.

Ограничения: показывается хвост наблюдения (~128 КБ на задачу — тот же предел,
что у встроенного списка задач); в меню не более 20 новых задач; это окна
внутри приложения (не окна ОС); после перезагрузки страницы окна закрываются.

## Feedback

Found a bug or have an idea? Open an issue at
[github.com/OWNER/dsh-plugin-background-console/issues](https://github.com/OWNER/dsh-plugin-background-console/issues).

## Development

```sh
npm test
```

Runs `tests/client.mjs`: it loads the browser bundle in a VM with fake React,
Client context, and job/session services, then checks slot registrations,
dictionary parity, and window/layout behaviour. No browser needed. The same checks run in CI on Node 20, 22, and 24.

## License

MIT - see [LICENSE](LICENSE).
