/*
 * Smena view layer.
 * Pure markup for the application shell, registers, object card and settings.
 * State and persistence stay in app.js; this file owns presentation decisions.
 */
(() => {
  "use strict";

  function create(app) {
    const esc = app.helpers.esc;
    const fmt = app.helpers.fmt;
    const late = app.helpers.late;
    const icon = app.helpers.icon;
    const normalizedContacts = app.helpers.normalizedContacts;
    const primaryContact = app.helpers.primaryContact;
    const faultSummaryCategory = app.helpers.faultSummaryCategory;
    const faultSummaryDefaults = app.helpers.faultSummaryDefaults;
    const directoryContains = app.helpers.directoryContains;
    const directoryNormalize = app.helpers.directoryNormalize;
    const archiveRangeMessage = app.helpers.archiveRangeMessage;
    const visible = app.helpers.visible;
    const urgentTasksEnabled = app.helpers.urgentTasksEnabled;

    const compactDate = new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });

    function fmtCompact(value) {
      if (!value) return "—";
      const date = new Date(value);
      return Number.isFinite(date.getTime()) ? compactDate.format(date) : "—";
    }

    function plural(value, one, few, many) {
      const n = Math.abs(Number(value) || 0) % 100;
      const n1 = n % 10;
      if (n > 10 && n < 20) return many;
      if (n1 === 1) return one;
      if (n1 >= 2 && n1 <= 4) return few;
      return many;
    }

    function initials(value) {
      return String(value || "")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toLocaleUpperCase("ru-RU"))
        .join("");
    }

    function taskPanel(task) {
      const object = app.helpers.obj(task);
      return String((object && object.panel) || task.panelSnapshot || "—");
    }

    function taskAddress(task) {
      const object = app.helpers.obj(task);
      return String((object && object.address) || task.addressSnapshot || "Адрес не указан");
    }

    function taskContacts(task) {
      const object = app.helpers.obj(task);
      return object ? normalizedContacts(object) : task.contactsSnapshot || [];
    }

    function badge(label, kind = "neutral", dot = true) {
      return `<span class="badge badge--${kind}">${dot ? '<i class="badge-dot" aria-hidden="true"></i>' : ""}${esc(label)}</span>`;
    }

    function statusBadges(task, done = task.status === "done") {
      const items = [];
      if (done) {
        items.push(badge("Завершена", "done"));
      } else {
        if (task.urgent) items.push(badge("Срочно", "danger"));
        if (late(task)) items.push(badge("Просрочена", "danger"));
        items.push(badge(task.status === "work" ? "В работе" : "Новая", task.status === "work" ? "work" : "neutral"));
        if (task.extension && task.extension.status === "pending") items.push(badge("Запрос продления", "warning"));
      }
      return `<span class="badges">${items.join("")}</span>`;
    }

    function dueInfo(task) {
      if (task.status === "done") {
        return { kind: "done", label: "Закрыта " + fmtCompact(task.completedAt), exact: fmt(task.completedAt) };
      }
      if (!task.dueAt) return { kind: "none", label: "Без срока", exact: "" };
      const end = new Date(task.dueAt).getTime();
      if (!Number.isFinite(end)) return { kind: "none", label: "Без срока", exact: "" };
      const diff = end - Date.now();
      const minutes = Math.max(1, Math.round(Math.abs(diff) / 60000));
      const hours = Math.floor(minutes / 60);
      const rest = minutes % 60;
      const amount = hours >= 48
        ? `${Math.round(hours / 24)} ${plural(Math.round(hours / 24), "день", "дня", "дней")}`
        : hours > 0
          ? `${hours} ч${rest ? " " + rest + " мин" : ""}`
          : `${minutes} мин`;
      if (diff < 0) return { kind: "late", label: "Просрочено на " + amount, exact: fmt(task.dueAt) };
      return { kind: hours < 2 ? "soon" : "ok", label: "Осталось " + amount, exact: fmt(task.dueAt) };
    }

    function contactText(contact) {
      if (!contact) return "Контакты не указаны";
      return [contact.name, contact.phone].filter(Boolean).join(" · ") || contact.position || "Контакт без данных";
    }

    function heading(title, description, actions = "", kicker = "") {
      return `<header class="page-head">
        <div class="page-head-copy">
          ${kicker ? `<p class="page-kicker">${kicker}</p>` : ""}
          <h1 tabindex="-1">${title}</h1>
          ${description ? `<p class="page-description">${description}</p>` : ""}
        </div>
        ${actions ? `<div class="page-actions">${actions}</div>` : ""}
      </header>`;
    }

    function empty(title, description, action = "") {
      return `<div class="empty-state">
        <span class="empty-icon">${icon("inbox")}</span>
        <h3>${title}</h3>
        <p>${description}</p>
        ${action || ""}
      </div>`;
    }

    function nav() {
      const pending = app.db.tasks.filter(
        (task) => !task.deletedAt && task.status !== "done" && task.extension && task.extension.status === "pending"
      ).length;
      const active = app.db.tasks.filter((task) => !task.deletedAt && task.status !== "done").length;
      const available = app.db.tasks.filter((task) => !task.deletedAt && task.status === "new").length;
      const items = [
        {
          page: app.role === "console" ? "tasks" : "board",
          label: app.role === "console" ? "Задачи" : "Мои задачи",
          icon: "inbox",
          count: app.role === "console" ? active : available,
          alert: app.role === "console" && pending > 0
        },
        { page: "archive", label: "Архив", icon: "archive" },
        { page: "directory", label: "Справочник", icon: "book" },
        { page: "settings", label: "Настройки", icon: "settings" }
      ];
      const activePage = app.page === "object" ? "directory" : app.page;
      return items
        .map((item) => {
          const selected = activePage === item.page;
          const count = item.count ? `<span class="nav-count${item.alert ? " is-alert" : ""}">${item.count}</span>` : "";
          return `<button class="nav${selected ? " is-active" : ""}" type="button" data-page="${item.page}"
            aria-label="${esc(item.label)}${item.count ? `, ${item.count}` : ""}"
            ${selected ? 'aria-current="page"' : ""}>
            ${icon(item.icon)}<span class="nav-label">${item.label}</span>${count}
          </button>`;
        })
        .join("");
    }

    function metrics(items) {
      return `<div class="metrics" data-count="${items.length}">${items
        .map(
          (item) => `<${item.action ? "button" : "div"} class="metric${item.active ? " is-active" : ""}${item.kind ? " metric--" + item.kind : ""}"
            ${item.action ? `type="button" data-task-filter="${item.action}" aria-pressed="${item.active ? "true" : "false"}"` : ""}>
            <span class="metric-label">${item.label}</span>
            <strong class="metric-value">${item.value}</strong>
            <span class="metric-hint">${item.hint || ""}</span>
          </${item.action ? "button" : "div"}>`
        )
        .join("")}</div>`;
    }

    function attentionBar(pending) {
      if (!pending) return "";
      return `<div class="attention-bar">
        <span class="attention-icon">${icon("clock")}</span>
        <div class="attention-copy">
          <strong>${pending} ${plural(pending, "запрос", "запроса", "запросов")} на продление</strong>
          <span>Техники ждут решения по срокам. Запросы видны в карточках задач.</span>
        </div>
        <button type="button" class="btn small secondary" data-task-filter="extension">Показать</button>
      </div>`;
    }

    function taskRow(task, done) {
      const contacts = taskContacts(task);
      const contact = primaryContact(contacts);
      const due = dueInfo(task);
      const selected = app.selectedTaskId === task.id;
      const result = String(task.result || "").trim();
      const comment = String(task.comment || "").trim();
      const resultLine = done ? [result, comment].filter(Boolean).join(" · ") : "";
      return `<button type="button" class="task-row${selected ? " is-selected" : ""}${task.urgent && !done ? " is-urgent" : ""}${late(task) && !done ? " is-overdue" : ""}"
        data-registry-task="${esc(task.id)}" aria-pressed="${selected ? "true" : "false"}">
        <span class="task-panel" title="Пультовый номер">${esc(taskPanel(task))}</span>
        <span class="task-main">
          <span class="task-title">${esc(taskAddress(task))}</span>
          <span class="task-fault">${esc(task.fault || "Неисправность не указана")}</span>
          ${resultLine ? `<span class="task-result">${esc(resultLine)}</span>` : ""}
          <span class="task-contact">${esc(contactText(contact))}</span>
        </span>
        <span class="task-side">
          ${statusBadges(task, done)}
          <span class="task-due${due.kind === "late" ? " is-late" : due.kind === "soon" ? " is-soon" : ""}" title="${esc(due.exact)}">${esc(done ? "Закрыта " + fmtCompact(task.completedAt) : due.label)}</span>
        </span>
        <span class="task-chevron" aria-hidden="true">${icon("chevron-right")}</span>
      </button>`;
    }

    function pagination(page, total, size, attribute) {
      const max = Math.max(0, Math.ceil(total / size) - 1);
      if (total <= size) return "";
      return `<div class="pagination">
        <button type="button" class="btn small secondary" data-${attribute}="prev" ${page <= 0 ? "disabled" : ""}>Назад</button>
        <span>Страница ${page + 1} из ${max + 1}</span>
        <button type="button" class="btn small secondary" data-${attribute}="next" ${page >= max ? "disabled" : ""}>Далее</button>
      </div>`;
    }

    function registry(tasks, done) {
      const size = 50;
      const max = Math.max(0, Math.ceil(tasks.length / size) - 1);
      const page = Math.min(app.registryPage, max);
      const rows = tasks.slice(page * size, page * size + size);
      const label = done ? "Завершённые задачи" : "Активные задачи";
      const sub = app.q ? `Поиск: «${esc(app.q)}»` : done ? "По дате закрытия" : "Сначала срочные и с ближайшим сроком";
      return `<div class="registry-layout">
        <section class="list-panel" aria-label="${label}">
          <div class="list-head">
            <div><span class="list-title">${label}</span><span class="list-count">${tasks.length}</span></div>
            <span class="list-sub">${sub}</span>
          </div>
          <div class="task-list">
            ${rows.length ? rows.map((task) => taskRow(task, done)).join("") : empty(
              app.q ? "Ничего не найдено" : done ? "Архив пока пуст" : "Активных задач нет",
              app.q ? "Измените запрос или сбросьте поиск." : done ? "Завершённые задачи появятся здесь." : "Новые обращения появятся здесь автоматически."
            )}
          </div>
          ${pagination(page, tasks.length, size, "registry-page")}
        </section>
        <aside class="inspector" id="registry-detail" aria-label="Подробности задачи">
          <div class="inspector-empty">
            <span class="empty-icon">${icon("panel")}</span>
            <h2>Выберите задачу</h2>
            <p>Здесь появятся контакты, срок, история и действия.</p>
          </div>
        </aside>
      </div>`;
    }

    function archiveFilters() {
      const labels = [
        ["all", "Все"],
        ["day", "Сутки"],
        ["week", "Неделя"],
        ["prevWeek", "Прошлая"],
        ["month", "Месяц"],
        ["prevMonth", "Прошлый"],
        ["custom", "Период"]
      ];
      return `<div class="filter-bar archive-toolbar">
        <div class="chip-group" role="group" aria-label="Период архива">
          ${labels.map(([key, label]) => `<button type="button" class="chip${app.archiveFilter === key ? " is-active" : ""}" data-archive-filter="${key}" aria-pressed="${app.archiveFilter === key}">${label}</button>`).join("")}
        </div>
        <div class="archive-date-range">
          <label class="date-field"><span>С</span><input type="date" data-archive-date="from" aria-label="Начало периода" value="${esc(app.archiveFrom)}"></label>
          <label class="date-field"><span>По</span><input type="date" data-archive-date="to" aria-label="Конец периода" value="${esc(app.archiveTo)}"></label>
        </div>
        <label class="select-field"><span>Сортировка</span><select data-archive-sort aria-label="Сортировка архива">
          <option value="recent" ${app.archiveSort === "recent" ? "selected" : ""}>Сначала новые</option>
          <option value="oldest" ${app.archiveSort === "oldest" ? "selected" : ""}>Сначала старые</option>
          <option value="panel" ${app.archiveSort === "panel" ? "selected" : ""}>По номеру</option>
        </select></label>
      </div>`;
    }

    function tasksPage() {
      const urgentEnabled = urgentTasksEnabled();
      const all = app.db.tasks.filter((task) => !task.deletedAt && task.status !== "done" && app.helpers.matches(task));
      const counts = {
        urgent: all.filter((task) => task.urgent).length,
        work: all.filter((task) => task.status === "work").length,
        overdue: all.filter((task) => late(task)).length,
        extension: all.filter((task) => task.extension && task.extension.status === "pending").length
      };
      const activeFilter = !urgentEnabled && (app.taskFilter === "urgent" || app.taskFilter === "overdue") ? "all" : app.taskFilter;
      let shown = all;
      if (activeFilter === "urgent") shown = all.filter((task) => task.urgent);
      else if (activeFilter === "work") shown = all.filter((task) => task.status === "work");
      else if (activeFilter === "overdue") shown = all.filter((task) => late(task));
      else if (activeFilter === "extension") shown = all.filter((task) => task.extension && task.extension.status === "pending");
      shown = shown.slice().sort(
        (a, b) =>
          Number(!!late(b)) - Number(!!late(a)) ||
          Number(!!b.urgent) - Number(!!a.urgent) ||
          (a.dueAt ? new Date(a.dueAt).getTime() : Infinity) - (b.dueAt ? new Date(b.dueAt).getTime() : Infinity) ||
          new Date(b.createdAt) - new Date(a.createdAt)
      );
      const filterLabel = { all: "Все активные", urgent: "Срочные", work: "В работе", overdue: "Просроченные", extension: "Запросы продления" }[activeFilter] || "Все активные";
      const head = heading(
        "Задачи",
        "Активные обращения, сроки и контакты объектов.",
        app.role === "console" ? `<button type="button" class="btn" data-act="new-task">${icon("plus")}Новая задача</button>` : "",
        "Диспетчерская"
      );
      const countItems = [
        { label: "Активные", value: all.length, hint: "Новые и в работе", action: "all", active: activeFilter === "all" },
        { label: "В работе", value: counts.work, hint: "Взяты техником", action: "work", active: activeFilter === "work", kind: "work" }
      ];
      if (urgentEnabled) {
        countItems.push(
          { label: "Просрочено", value: counts.overdue, hint: "Срок истёк", action: "overdue", active: activeFilter === "overdue", kind: "danger" },
          { label: "Срочные", value: counts.urgent, hint: "Высокий приоритет", action: "urgent", active: activeFilter === "urgent", kind: "danger" }
        );
      }
      return `${head}
        ${metrics(countItems)}
        ${attentionBar(counts.extension)}
        <div class="result-bar">
          <span class="result-current">${filterLabel}<b>${shown.length}</b></span>
          ${activeFilter !== "all" ? `<button type="button" class="btn small text" data-task-filter="all">Сбросить фильтр</button>` : ""}
        </div>
        ${registry(shown, false)}`;
    }

    function techCard(task) {
      const contact = primaryContact(taskContacts(task));
      const due = dueInfo(task);
      const pending = task.extension && task.extension.status === "pending";
      return `<article class="board-card${task.urgent ? " is-urgent" : ""}${task.status === "work" ? " is-work" : ""}">
        <div class="board-card-head">
          <span class="task-panel">${esc(taskPanel(task))}</span>
          ${statusBadges(task)}
        </div>
        <button type="button" class="board-card-body" data-act="details" data-id="${esc(task.id)}">
          <span class="board-address">${esc(taskAddress(task))}</span>
          <span class="board-fault">${esc(task.fault || "Неисправность не указана")}</span>
          <span class="board-contact">${icon("phone")}${esc(contactText(contact))}</span>
        </button>
        <div class="board-card-foot">
          <span class="task-due${due.kind === "late" ? " is-late" : due.kind === "soon" ? " is-soon" : ""}" title="${esc(due.exact)}">${esc(due.label)}</span>
          <div class="board-actions">
            ${task.status === "new" ? `<button type="button" class="btn small" data-act="take" data-id="${esc(task.id)}">Взять</button>` : ""}
            ${task.status === "work" ? `<button type="button" class="btn small" data-act="finish" data-id="${esc(task.id)}">Завершить</button>` : ""}
            <button type="button" class="btn small secondary" data-act="details" data-id="${esc(task.id)}">${pending ? "Запрос" : "Открыть"}</button>
          </div>
        </div>
      </article>`;
    }

    function techPage() {
      const urgentEnabled = urgentTasksEnabled();
      const all = app.db.tasks.filter((task) => !task.deletedAt && task.status !== "done" && app.helpers.matches(task));
      const available = all.filter((task) => task.status === "new").sort(
        (a, b) => Number(!!b.urgent) - Number(!!a.urgent) || new Date(a.createdAt) - new Date(b.createdAt)
      );
      const work = all.filter((task) => task.status === "work").sort(
        (a, b) => Number(!!late(b)) - Number(!!late(a)) || new Date(a.takenAt || a.createdAt) - new Date(b.takenAt || b.createdAt)
      );
      const countItems = [
        { label: "Доступно", value: available.length, hint: "Можно взять", kind: "work" },
        { label: "В работе", value: work.length, hint: "Открытые задачи" }
      ];
      if (urgentEnabled) {
        countItems.push(
          { label: "Срочные", value: all.filter((task) => task.urgent).length, hint: "Высокий приоритет", kind: "danger" },
          { label: "Просрочено", value: all.filter((task) => late(task)).length, hint: "Требуют внимания", kind: "danger" }
        );
      }
      return `${heading(
        "Доска техника",
        "Доступные задачи и работа в процессе. Данные обновляются автоматически.",
        "",
        "Смена"
      )}
        ${metrics(countItems)}
        <div class="board">
          <section class="board-column" aria-labelledby="board-available">
            <header class="board-column-head"><div><span class="board-kicker">Очередь</span><h2 id="board-available">Доступные</h2></div><span class="list-count">${available.length}</span></header>
            <div class="board-list">${available.length ? available.map(techCard).join("") : empty("Свободных задач нет", "Новые обращения появятся здесь автоматически.")}</div>
          </section>
          <section class="board-column" aria-labelledby="board-work">
            <header class="board-column-head"><div><span class="board-kicker">В процессе</span><h2 id="board-work">В работе</h2></div><span class="list-count">${work.length}</span></header>
            <div class="board-list">${work.length ? work.map(techCard).join("") : empty("Нет задач в работе", "Возьмите задачу из очереди, чтобы начать.")}</div>
          </section>
        </div>`;
    }

    function archivePage() {
      const tasks = visible(true);
      const message = archiveRangeMessage();
      return `${heading("Архив", "Завершённые задачи, результаты работ и история обслуживания.", "", "Реестр")}
        ${archiveFilters()}
        ${message ? `<p class="form-message" role="status">${esc(message)}</p>` : ""}
        <div class="result-bar"><span class="result-current">Найдено<b>${tasks.length}</b></span><span class="result-note">${app.q ? `Поиск: «${esc(app.q)}»` : "По времени закрытия"}</span></div>
        ${registry(tasks, true)}`;
    }

    function directoryRow(object) {
      const note = String(object.note || "").trim();
      const contact = primaryContact(normalizedContacts(object));
      const aliases = Array.isArray(object.aliases) ? object.aliases.length : 0;
      return `<button type="button" class="directory-row" data-object="${esc(object.id)}">
        <span class="directory-panel">${esc(object.panel || "—")}${aliases ? `<i class="alias-mark" title="Есть прежние номера">${aliases}</i>` : ""}</span>
        <span class="directory-location">
          <strong class="directory-address">${esc(object.address || object.name || "Адрес не указан")}</strong>
          ${note ? `<span class="directory-note" title="${esc(note)}">${esc(note)}</span>` : ""}
          ${object.deleted ? '<span class="directory-deleted">Удалён из справочника</span>' : ""}
        </span>
        <span class="directory-contact">${esc((contact && contact.phone) || "—")}</span>
        <span class="directory-count" title="Задач по объекту">${app.helpers.taskCountForObject(object.id)}</span>
        <span class="directory-chevron" aria-hidden="true">${icon("chevron-right")}</span>
      </button>`;
    }

    function directoryPage() {
      if (app.directoryQuery !== app.q) {
        app.directoryQuery = app.q;
        app.directoryOffset = 0;
      }
      const objects = app.db.objects.filter(
        (object) =>
          !app.q ||
          [object.panel, object.address, object.name, object.note, ...(object.aliases || []).map((alias) => alias.number),
            ...normalizedContacts(object).flatMap((contact) => [contact.phone, contact.name, contact.position])]
            .some((value) => directoryContains(value, app.q))
      );
      objects.sort(
        (a, b) =>
          Number(!!a.deleted) - Number(!!b.deleted) ||
          String(app.directorySort === "address" ? a.address || "" : a.panel || "").localeCompare(
            String(app.directorySort === "address" ? b.address || "" : b.panel || ""), "ru", { numeric: true }
          )
      );
      const size = 50;
      const maxOffset = Math.max(0, Math.floor((objects.length - 1) / size) * size);
      app.directoryOffset = Math.min(app.directoryOffset, maxOffset);
      const rows = objects.slice(app.directoryOffset, app.directoryOffset + size);
      const actions = app.role === "console"
        ? `<button type="button" class="btn" data-act="new-object">${icon("plus")}Новый объект</button>
           <button type="button" class="btn secondary" data-act="import-screenshot">${icon("image")}Импорт скриншота</button>`
        : "";
      return `${heading("Справочник", "Объекты, контакты и история обслуживания.", actions, "База объектов")}
        <div class="directory-toolbar">
          <span class="directory-total">${objects.length} ${plural(objects.length, "объект", "объекта", "объектов")}${app.q ? ` по запросу «${esc(app.q)}»` : ""}</span>
          <label class="select-field"><span>Сортировка</span><select data-directory-sort aria-label="Сортировка объектов">
            <option value="panel" ${app.directorySort === "panel" ? "selected" : ""}>По номеру</option>
            <option value="address" ${app.directorySort === "address" ? "selected" : ""}>По адресу</option>
          </select></label>
        </div>
        ${rows.length
          ? `<div class="directory-registry">
              <div class="directory-head" aria-hidden="true"><span>Пультовый №</span><span>Объект</span><span>Телефон</span><span>Задач</span><span></span></div>
              ${rows.map(directoryRow).join("")}
            </div>`
          : empty(app.q ? "Ничего не найдено" : "Справочник пуст", app.q ? "Попробуйте номер, адрес, контакт или прежний номер." : "Добавьте первый объект или импортируйте карточку из скриншота.")}
        ${pagination(Math.floor(app.directoryOffset / size), objects.length, size, "directory-page")}`;
    }

    function eventItem(event, withObject = false) {
      const object = app.db.objects.find((item) => item.id === event.objectId);
      return `<div class="timeline-item">
        <span class="timeline-marker" aria-hidden="true"></span>
        <div class="timeline-copy">
          <p>${esc(event.text)}</p>
          <time datetime="${esc(event.at)}">${withObject && object ? `${esc(object.address)} · ` : ""}${esc(fmt(event.at))}</time>
        </div>
      </div>`;
    }

    function historyTask(task) {
      const done = task.status === "done";
      const contact = primaryContact(taskContacts(task));
      return `<article class="history-task">
        <div class="history-task-head">
          <span class="task-panel">${esc(taskPanel(task))}</span>
          ${statusBadges(task, done)}
          <time datetime="${esc(task.createdAt)}">${esc(fmtCompact(task.createdAt))}</time>
        </div>
        <h3>${esc(task.fault)}</h3>
        <p class="history-contact">${esc(contactText(contact))}</p>
        ${done && task.result ? `<div class="history-result"><strong>${esc(task.result)}</strong>${task.comment ? `<span>${esc(task.comment)}</span>` : ""}</div>` : ""}
        <div class="history-task-foot">
          <span>${done ? `Закрыта ${esc(fmtCompact(task.completedAt))}` : "Активная задача"}</span>
          <button type="button" class="btn small secondary" data-act="details" data-id="${esc(task.id)}">Подробнее</button>
        </div>
      </article>`;
    }

    function contactCards(rows) {
      if (!rows || !rows.length) return '<p class="muted-copy">Контакты не указаны.</p>';
      return `<div class="contact-cards">${rows
        .map((contact) => {
          const dial = String(contact.phone || "").replace(/[^0-9+*#,;]/g, "");
          return `<div class="contact-card">
            <span class="contact-avatar" aria-hidden="true">${esc(initials(contact.name) || "?")}</span>
            <div class="contact-card-copy">
              <strong>${esc(contact.name || "Без имени")}</strong>
              <span>${esc(contact.position || "Контакт объекта")}</span>
              ${contact.phone ? `<a class="phone-link" href="tel:${esc(dial)}">${icon("phone")}${esc(contact.phone)}</a>` : '<span class="contact-no-phone">Телефон не указан</span>'}
            </div>
          </div>`;
        })
        .join("")}</div>`;
    }

    function objectPage() {
      const object = app.db.objects.find((item) => item.id === app.picked);
      if (!object) {
        app.page = "directory";
        return directoryPage();
      }
      if (app.historyObjectId !== object.id) {
        app.historyObjectId = object.id;
        app.objectHistoryPage = 0;
      }
      const tasks = app.db.tasks
        .filter((task) => task.objectId === object.id && !task.deletedAt)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const changes = app.db.events
        .filter((event) => event.objectId === object.id && !event.taskId)
        .sort((a, b) => new Date(b.at) - new Date(a.at));
      const numbers = [object.panel, ...(object.aliases || []).map((alias) => alias.number)].filter(Boolean);
      const done = tasks.filter((task) => task.status === "done");
      const active = tasks.filter((task) => task.status !== "done");
      const contacts = normalizedContacts(object);
      const counts = new Map();
      for (const task of tasks) {
        const category = faultSummaryCategory(task.fault);
        if (category) counts.set(category, (counts.get(category) || 0) + 1);
      }
      const maxCount = Math.max(1, ...counts.values(), 1);
      const totalPages = Math.max(1, Math.ceil(tasks.length / 50));
      app.objectHistoryPage = Math.min(app.objectHistoryPage, totalPages - 1);
      const pageTasks = tasks.slice(app.objectHistoryPage * 50, app.objectHistoryPage * 50 + 50);
      const back = `<button type="button" class="back-link" data-act="back">${icon("arrow-left")}Справочник</button>`;
      return `${back}
        <header class="object-head">
          <div class="object-title">
            <div class="object-panel-line"><span class="task-panel task-panel--large">${esc(object.panel)}</span>${object.deleted ? '<span class="badge badge--danger">Удалён</span>' : `<span class="badge badge--done">${active.length ? "На обслуживании" : "Без активных задач"}</span>`}</div>
            <h1 tabindex="-1">${esc(object.address || "Адрес не указан")}</h1>
            <p>${numbers.length > 1 ? `Текущий и ${numbers.length - 1} ${plural(numbers.length - 1, "прежний номер", "прежних номера", "прежних номеров")}` : "Карточка объекта и история обслуживания"}</p>
          </div>
          ${app.role === "console" ? `<div class="page-actions"><button type="button" class="btn secondary" data-act="edit-object" data-id="${esc(object.id)}">${icon("edit")}Редактировать</button></div>` : ""}
        </header>
        ${object.deleted ? '<div class="notice notice--warning">Запись удалена из справочника. История задач сохранена.</div>' : ""}
        <div class="object-stats">
          <div><span>Текущий номер</span><strong>${esc(object.panel)}</strong></div>
          <div><span>Активные задачи</span><strong>${active.length}</strong></div>
          <div><span>Завершено</span><strong>${done.length}</strong></div>
          <div><span>Контакты</span><strong>${contacts.length}</strong></div>
        </div>
        <div class="object-layout">
          <div class="object-main">
            <section class="panel">
              <header class="panel-head"><h2>Контакты</h2><span>${contacts.length}</span></header>
              ${contactCards(contacts)}
            </section>
            <section class="panel">
              <header class="panel-head"><h2>Примечание</h2></header>
              ${object.note ? `<p class="note-copy">${esc(object.note)}</p>` : '<p class="muted-copy">Примечание не заполнено.</p>'}
            </section>
            <section class="panel">
              <header class="panel-head"><h2>История задач</h2><span>${tasks.length}</span></header>
              ${pageTasks.length ? `<div class="history-list">${pageTasks.map(historyTask).join("")}</div>` : empty("История пока пуста", "Создание и выполнение задач появятся здесь.")}
              ${tasks.length > 50 ? `<div class="pagination">
                <button type="button" class="btn small secondary" data-object-history-page="prev" ${app.objectHistoryPage === 0 ? "disabled" : ""}>Назад</button>
                <span>Страница ${app.objectHistoryPage + 1} из ${totalPages}</span>
                <button type="button" class="btn small secondary" data-object-history-page="next" ${app.objectHistoryPage + 1 >= totalPages ? "disabled" : ""}>Далее</button>
              </div>` : ""}
            </section>
          </div>
          <aside class="object-side">
            <section class="panel">
              <header class="panel-head"><h2>Номера</h2></header>
              <div class="number-list">${numbers.map((number, index) => `<div class="number-row"><span>${esc(number)}</span><small>${index === 0 ? "текущий" : "прежний"}</small></div>`).join("")}</div>
            </section>
            <section class="panel">
              <header class="panel-head"><h2>Сводка неисправностей</h2></header>
              <div class="fault-list">${[...new Set([...faultSummaryDefaults, ...counts.keys()])].map((fault) => {
                const value = counts.get(fault) || 0;
                return `<div class="fault-row"><span>${esc(fault)}</span><span class="fault-track"><i style="width:${Math.round((value / maxCount) * 100)}%"></i></span><b>${value}</b></div>`;
              }).join("")}</div>
            </section>
            ${changes.length ? `<details class="fold panel fold-panel"><summary>Журнал изменений <span>${changes.length}</span></summary><div class="timeline">${changes.map((event) => eventItem(event)).join("")}</div></details>` : ""}
          </aside>
        </div>`;
    }

    function switchControl(attribute, checked, label) {
      return `<label class="switch"><input type="checkbox" ${attribute} ${checked ? "checked" : ""}><span class="switch-track" aria-hidden="true"></span><span class="switch-label">${label}</span></label>`;
    }

    function settingRow(title, description, control) {
      return `<div class="setting-row"><div class="setting-copy"><h3>${title}</h3><p>${description}</p></div><div class="setting-control">${control}</div></div>`;
    }

    function settingsGroup(title, description, rows) {
      return `<section class="settings-group"><header><h2>${title}</h2>${description ? `<p>${description}</p>` : ""}</header><div class="settings-rows">${rows}</div></section>`;
    }

    function settingsPage() {
      const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      const appearance = [
        settingRow(
          "Тема",
          "Светлая для дневной смены, тёмная для работы в помещении с низким освещением.",
          `<div class="segmented" role="group" aria-label="Цветовая тема">
            <button type="button" class="segmented-option${theme === "light" ? " is-active" : ""}" data-theme-choice="light" aria-pressed="${theme === "light"}">${icon("sun")}Светлая</button>
            <button type="button" class="segmented-option${theme === "dark" ? " is-active" : ""}" data-theme-choice="dark" aria-pressed="${theme === "dark"}">${icon("moon")}Тёмная</button>
          </div>`
        ),
        settingRow(
          "Анимация",
          "Мягкая пульсация индикатора задач в работе. Отключите для полностью статичного интерфейса.",
          switchControl("data-animation-toggle", app.helpers.animationsEnabled(), "Показывать")
        ),
        settingRow(
          "Масштаб интерфейса",
          "Шаг 10%, диапазон 50–200%. Настройка действует на всё приложение.",
          `<div class="stepper" role="group" aria-label="Масштаб интерфейса">
            <button type="button" class="icon-btn" data-scale="down" aria-label="Уменьшить масштаб на 10%" ${app.uiScale <= 0.5 ? "disabled" : ""}>−</button>
            <output class="stepper-value" aria-live="polite">${Math.round(app.uiScale * 100)}%</output>
            <button type="button" class="icon-btn" data-scale="up" aria-label="Увеличить масштаб на 10%" ${app.uiScale >= 2 ? "disabled" : ""}>+</button>
            <button type="button" class="btn small text" data-scale="reset" ${app.uiScale === 1 ? "disabled" : ""}>Сбросить</button>
          </div>`
        )
      ].join("");

      const taskRows = app.role === "console"
        ? [
            settingRow(
              "Срочные задачи",
              "Разрешает отмечать новые задачи как срочные. Уже созданные задачи не меняются.",
              switchControl("data-feature-toggle=\"smena.urgentTasks.v1\"", app.helpers.urgentTasksEnabled(), "Разрешить")
            ),
            settingRow(
              "Срок выполнения",
              "Разрешает выбирать срок при создании задачи. Существующие сроки сохраняются.",
              switchControl("data-feature-toggle=\"smena.deadlines.v1\"", app.helpers.deadlinesEnabled(), "Разрешить")
            )
          ].join("")
        : "";

      const session = settingRow(
        "Текущий сеанс",
        `${esc(app.staffName || "Сотрудник")} · ${app.role === "console" ? "Пульт" : "Техник"}. Выход потребует повторного входа.`,
        `<button type="button" class="btn secondary" data-act="logout-app">${icon("log-out")}Выйти</button>`
      );
      const backup = settingRow(
        "Резервная копия",
        app.role === "console" ? "Экспорт и импорт общей базы. Файл шифруется отдельным паролем." : "Экспорт общей базы. Импорт доступен пульту.",
        `<button type="button" class="btn secondary" data-act="backup">${icon("download")}Импорт и экспорт</button>`
      );
      const storage = settingRow(
        "Общая база",
        `Supabase · ${app.db.objects.length} ${plural(app.db.objects.length, "объект", "объекта", "объектов")} · ${app.db.tasks.length} ${plural(app.db.tasks.length, "задача", "задачи", "задач")} · ${app.db.events.length} ${plural(app.db.events.length, "событие", "события", "событий")}.`,
        `<span class="status-pill">${icon("database")}Общая база</span>`
      );
      const danger = app.role === "console"
        ? settingRow(
            "Корзина",
            `В корзине ${app.helpers.allTrash().length} ${plural(app.helpers.allTrash().length, "задача", "задачи", "задач")}. Хранение 30 дней.`,
            `<button type="button" class="btn secondary" data-act="open-trash">${icon("trash")}Открыть</button>`
          ) +
          settingRow(
            "Сброс на устройстве",
            "Возвращает личные настройки и завершает сеанс. Общая база не удаляется.",
            `<button type="button" class="btn danger-outline" data-act="reset-all">Сбросить</button>`
          )
        : "";

      return `${heading("Настройки", "Внешний вид, сеанс и управление общей базой.", "", "Рабочее пространство")}
        <div class="settings-layout">
          ${settingsGroup("Внешний вид", "Персональные настройки этого устройства.", appearance)}
          ${taskRows ? settingsGroup("Задачи", "Общие правила для новых обращений.", taskRows) : ""}
          ${settingsGroup("Сеанс", "", session)}
          ${settingsGroup("Данные", "Состояние общего хранилища и резервные копии.", storage + backup)}
          ${danger ? settingsGroup("Обслуживание", "Операции, требующие внимания.", danger) : ""}
        </div>`;
    }

    function fact(label, value, extra = "") {
      return `<div class="fact"><span>${label}</span><strong>${value}</strong>${extra}</div>`;
    }

    function detailActions(task) {
      const object = app.helpers.obj(task);
      const pending = task.extension && task.extension.status === "pending";
      const actions = [];
      if (app.role === "tech" && task.status === "new") {
        actions.push(`<button type="button" class="btn" data-act="take" data-id="${esc(task.id)}">${icon("check")}Взять в работу</button>`);
        actions.push(`<button type="button" class="btn secondary" data-act="extend" data-id="${esc(task.id)}">Запросить продление</button>`);
      } else if (app.role === "tech" && task.status === "work") {
        actions.push(`<button type="button" class="btn" data-act="finish" data-id="${esc(task.id)}">${icon("check")}Завершить</button>`);
        actions.push(`<button type="button" class="btn secondary" data-act="extend" data-id="${esc(task.id)}">Запросить продление</button>`);
        actions.push(`<button type="button" class="btn text" data-act="undo-take" data-id="${esc(task.id)}">Отменить взятие</button>`);
      } else if (app.role === "console" && task.status !== "done") {
        if (pending) actions.push(`<button type="button" class="btn" data-act="review" data-id="${esc(task.id)}">${icon("clock")}Рассмотреть продление</button>`);
        actions.push(`<button type="button" class="btn${pending ? " secondary" : ""}" data-act="finish" data-id="${esc(task.id)}">Завершить с пульта</button>`);
      }
      if (object) actions.push(`<button type="button" class="btn secondary" data-act="object-history" data-id="${esc(task.id)}">История объекта</button>`);
      if (app.role === "console") actions.push(`<button type="button" class="btn text danger-text" data-act="trash-task" data-id="${esc(task.id)}">В корзину</button>`);
      return `<div class="task-detail-actions">${actions.join("")}</div>`;
    }

    function taskDetails(task) {
      const object = app.helpers.obj(task);
      const events = app.db.events
        .filter((event) => event.taskId === task.id)
        .sort((a, b) => new Date(a.at) - new Date(b.at));
      const contacts = taskContacts(task);
      const panel = taskPanel(task);
      const address = taskAddress(task);
      const history = Array.isArray(task.panelHistory) && task.panelHistory.length ? task.panelHistory : [task.panelSnapshot];
      const due = dueInfo(task);
      const done = task.status === "done";
      const pending = task.extension && task.extension.status === "pending";
      const extension = task.extension;
      const content = `
        <div class="detail-body">
          <div class="detail-top">
            ${statusBadges(task, done)}
            <span class="detail-number">${esc(panel)}</span>
          </div>
          <h2 class="detail-fault">${esc(task.fault || "Неисправность не указана")}</h2>
          <div class="detail-address-row">
            <span>${esc(address)}</span>
            <button type="button" class="icon-btn" data-copy="${esc(address)}" aria-label="Копировать адрес" title="Копировать адрес">${icon("copy")}</button>
            <button type="button" class="icon-btn" data-copy="${esc(panel)}" aria-label="Копировать номер" title="Копировать номер">${icon("hash")}</button>
          </div>
          ${pending ? `<div class="request-banner">
            <div class="request-copy"><span class="badge badge--warning">${icon("clock")}Запрос продления</span>
              <strong>${extension.hours ? `Техник просит +${extension.hours} ч` : "Техник просит снять срок"}</strong>
              ${extension.comment ? `<p>${esc(extension.comment)}</p>` : ""}
            </div>
            ${app.role === "console" ? `<button type="button" class="btn small" data-act="review" data-id="${esc(task.id)}">Рассмотреть</button>` : '<span class="request-wait">Ожидает пульта</span>'}
          </div>` : ""}
          <div class="fact-grid">
            ${fact("Создана", esc(fmt(task.createdAt)))}
            ${fact("Срок", task.dueAt ? esc(fmt(task.dueAt)) : "Без срока", `<span class="fact-note${due.kind === "late" ? " is-late" : ""}">${esc(done ? "" : due.label)}</span>`)}
            ${done ? fact("Закрыта", esc(fmt(task.completedAt))) : fact("Взята", task.takenAt ? esc(fmt(task.takenAt)) : "Ещё не взята")}
            ${done ? fact("Результат", esc(task.result || "Не указан")) : fact("Статус", task.status === "work" ? "В работе" : "Ожидает техника")}
          </div>
          ${done && task.comment ? `<section class="detail-section"><h3>Комментарий</h3><p class="note-copy">${esc(task.comment)}</p></section>` : ""}
          <section class="detail-section">
            <div class="section-line"><h3>Контакты</h3><span>${contacts.length}</span></div>
            ${contactCards(contacts)}
          </section>
          ${object && object.note ? `<section class="detail-section"><div class="section-line"><h3>Примечание объекта</h3></div><p class="note-copy">${esc(object.note)}</p></section>` : ""}
          ${history.length > 1 ? `<details class="fold"><summary>История номеров <span>${history.length}</span></summary><p class="number-chain">${history.map(esc).join(" → ")}</p></details>` : ""}
          <section class="detail-section">
            <div class="section-line"><h3>История изменений</h3><span>${events.length}</span></div>
            ${events.length ? `<div class="timeline">${events.map((event) => eventItem(event)).join("")}</div>` : '<p class="muted-copy">Изменений пока не было.</p>'}
          </section>
        </div>`;
      return {
        panel,
        kicker: done ? "Архив" : pending ? "Требует решения" : "Задача",
        title: `Задача ${panel}`,
        content,
        actions: detailActions(task)
      };
    }

    return {
      nav,
      heading,
      empty,
      metrics,
      tasksPage,
      techPage,
      archivePage,
      directoryPage,
      objectPage,
      settingsPage,
      taskDetails,
      taskRow,
      directoryRow,
      eventItem,
      historyTask,
      statusBadges,
      dueInfo
    };
  }

  window.SmenaViews = Object.freeze({ create });
})();
