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

    const closedDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" });
    const closedTime = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });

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

    function badge(label, kind) {
      return `<span class="badge badge--${kind}"><i class="badge-dot" aria-hidden="true"></i>${esc(label)}</span>`;
    }

    function statusBadges(task, done = task.status === "done", showUrgency = true, showWork = true) {
      const items = [];
      if (!done) {
        if (showUrgency && task.urgent) items.push(badge("Срочно", "danger"));
        if (late(task)) items.push(badge("Просрочена", "danger"));
        if (showWork && task.status === "work") items.push(badge("В работе", "work"));
        if (task.extension && task.extension.status === "pending") items.push(badge("Запрос продления", "warning"));
      }
      return items.length ? `<span class="badges">${items.join("")}</span>` : "";
    }

    function dueInfo(task) {
      if (task.status === "done") {
        return { kind: "done", completedAt: task.completedAt, label: "Закрыта " + fmtCompact(task.completedAt), exact: fmt(task.completedAt) };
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
      if (diff < 0) return { kind: "late", amount, label: "Просрочено на " + amount, exact: fmt(task.dueAt) };
      return { kind: hours < 2 ? "soon" : "ok", amount, label: "Осталось " + amount, exact: fmt(task.dueAt) };
    }

    function contactText(contact) {
      return [contact.name, contact.phone].filter(Boolean).join(" · ") || contact.position || "Контакт без данных";
    }

    function heading(title, actions = "") {
      return `<header class="page-head">
        <div class="page-head-copy"><h1 tabindex="-1">${title}</h1></div>
        ${actions ? `<div class="page-actions">${actions}</div>` : ""}
      </header>`;
    }

    function empty(title, description, action = "") {
      return `<div class="empty-state">
        <span class="empty-icon">${icon("inbox")}</span>
        <h3>${title}</h3>
        ${description ? `<p>${description}</p>` : ""}
        ${action || ""}
      </div>`;
    }

    function nav() {
      const pending = app.db.tasks.filter(
        (task) => !task.deletedAt && task.status !== "done" && task.extension && task.extension.status === "pending"
      ).length;
      const active = app.db.tasks.filter((task) => !task.deletedAt && task.status !== "done").length;
      const items = [
        {
          page: app.role === "console" ? "tasks" : "board",
          label: "Задачи",
          icon: "inbox",
          count: active,
          alert: app.role === "console" && pending > 0
        },
        { page: "service", label: "Техобслуживание", icon: "wrench" },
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
            ${icon(item.icon)}<span class="nav-label">${item.page==="service" ? '<span class="service-long">Техобслуживание</span>' : item.label}</span>${count}
          </button>`;
        })
        .join("");
    }

    const filterIcons = { all: "inbox", work: "wrench", urgent: "alert", overdue: "clock", extension: "clock" };
    function metrics(items) {
      return `<div class="metrics" data-count="${items.length}">${items
        .map(
          (item) => `<${item.action ? "button" : "div"} class="metric${item.active ? " is-active" : ""}${item.kind ? " metric--" + item.kind : ""}"
            ${item.action ? `type="button" data-task-filter="${item.action}" aria-pressed="${item.active ? "true" : "false"}"` : ""}>
            <span class="metric-label">${item.label}</span>
            <span class="filter-symbol" aria-hidden="true">${icon(filterIcons[item.action])}</span>
            <strong class="metric-value">${item.value}</strong>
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
        </div>
        <button type="button" class="btn small secondary" data-task-filter="extension">Показать</button>
      </div>`;
    }

    function panelWithDue(number, due, urgent, working) {
      const panel = `<span class="task-panel" title="Пультовый номер">${esc(number)}</span>`;
      if (due.kind === "done") {
        const date = new Date(due.completedAt);
        const stamp = due.completedAt && Number.isFinite(date.getTime())
          ? `<time class="task-closed" datetime="${esc(date.toISOString())}" title="${esc(due.exact)}" aria-label="Закрыта ${esc(due.exact)}">
              <span>${closedDate.format(date)}</span><span>${closedTime.format(date)}</span>
            </time>`
          : "";
        return `<span class="task-identity">${panel}${stamp}</span>`;
      }
      const tone = due.kind === "late" ? " is-late" : due.kind === "soon" ? " is-soon" : "";
      const timer = due.amount
        ? `${icon("clock")}${esc(due.amount)}`
        : urgentTasksEnabled() ? esc(due.label) : "";
      return `<span class="task-identity">${panel}
        ${urgent ? badge("Срочно", "danger") : ""}
        ${working ? badge("В работе", "work") : ""}
        ${timer ? `<span class="task-due${tone}" title="${esc(due.exact)}">${timer}</span>` : ""}
      </span>`;
    }

    function taskRow(task, done = task.status === "done") {
      const contacts = taskContacts(task);
      const contact = primaryContact(contacts);
      const due = dueInfo(task);
      const badges = statusBadges(task, done, false, false);
      const result = String(task.result || "").trim();
      const comment = String(task.comment || "").trim();
      const row = `<button type="button" class="task-row${task.urgent && !done ? " is-urgent" : ""}${late(task) && !done ? " is-overdue" : ""}"
        data-act="details" data-id="${esc(task.id)}" aria-haspopup="dialog">
        ${panelWithDue(taskPanel(task), due, task.urgent, !done && task.status === "work")}
        <span class="task-main">
          <span class="task-title">${esc(taskAddress(task))}</span>
          <span class="task-fault">${icon("wrench")}${task.serviceFor ? "ТО · " : ""}${esc(task.fault || "Неисправность не указана")}</span>
          ${done && result ? `<span class="task-result">${icon("check")}${esc(result)}</span>` : ""}
          ${done && comment ? `<span class="task-comment">${esc(comment)}</span>` : ""}
          ${contact ? `<span class="task-contact">${icon("phone")}${esc(contactText(contact))}</span>` : ""}
          ${badges}
        </span>
        <span class="task-chevron" aria-hidden="true">${icon("chevron-right")}</span>
      </button>`;
      if (app.role !== "tech" || done || !["new", "work"].includes(task.status)) return row;
      return `<div class="task-swipe" data-anchor="swipe-${esc(task.id)}" data-status="${task.status}">
        <div class="swipe-actions" inert>
          <button type="button" data-swipe="object-history" aria-label="История объекта">${icon("book")}<span>История</span></button>
          <button type="button" data-swipe="extend" aria-label="Запросить продление">${icon("clock")}<span>Продлить</span></button>
          ${task.status === "work"
            ? `<button type="button" data-swipe="finish">${icon("check")}<span>Завершить</span></button>`
            : `<button type="button" data-swipe="take" aria-label="Взять в работу">${icon("check")}<span>Взять</span></button>`}
        </div>
        ${task.status === "work" ? `<span class="swipe-undo" aria-hidden="true">${icon("arrow-left")} Отменить взятие</span>` : ""}
        ${row}
      </div>`;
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
      return `<section class="list-panel" data-anchor="registry" aria-label="${label}">
          <div class="task-list">
            ${rows.length ? rows.map((task) => taskRow(task, done)).join("") : empty(
              app.q ? "Ничего не найдено" : done ? "Архив пока пуст" : "Активных задач нет",
              app.q ? "Измените запрос или сбросьте поиск." : ""
            )}
          </div>
          ${pagination(page, tasks.length, size, "registry-page")}
        </section>`;
    }

    function archiveFilters() {
      const labels = [
        ["all", "За всё время"],
        ["day", "Сутки"],
        ["week", "Эта неделя"],
        ["prevWeek", "Прошлая неделя"],
        ["month", "Этот месяц"],
        ["prevMonth", "Прошлый месяц"],
        ["custom", "Свой период"]
      ];
      return `<div class="archive-toolbar">
        <label class="select-field"><select data-archive-filter aria-label="Период архива">
          ${labels.map(([key, label]) => `<option value="${key}" ${app.archiveFilter === key ? "selected" : ""}>${label}</option>`).join("")}
        </select></label>
        <label class="select-field"><select data-archive-sort aria-label="Сортировка архива">
          <option value="recent" ${app.archiveSort === "recent" ? "selected" : ""}>Сначала новые</option>
          <option value="oldest" ${app.archiveSort === "oldest" ? "selected" : ""}>Сначала старые</option>
          <option value="panel" ${app.archiveSort === "panel" ? "selected" : ""}>По номеру</option>
        </select></label>
        ${app.archiveFilter === "custom" ? `
          <label class="date-field"><span>С</span><input type="date" data-archive-date="from" aria-label="Начало периода" value="${esc(app.archiveFrom)}"></label>
          <label class="date-field"><span>По</span><input type="date" data-archive-date="to" aria-label="Конец периода" value="${esc(app.archiveTo)}"></label>` : ""}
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
        app.role === "console" ? `<button type="button" class="btn" data-act="new-task">${icon("plus")}Новая задача</button>` : ""
      );
      const countItems = [
        { label: "Активные", value: all.length, action: "all", active: activeFilter === "all" },
        { label: "В работе", value: counts.work, action: "work", active: activeFilter === "work", kind: "work" }
      ];
      if (urgentEnabled) {
        countItems.push(
          { label: "Срочные", value: counts.urgent, action: "urgent", active: activeFilter === "urgent", kind: "danger" },
          { label: "Просрочено", value: counts.overdue, action: "overdue", active: activeFilter === "overdue", kind: "danger" }
        );
      }
      return `<div class="task-board">
        ${head}
        ${metrics(countItems)}
        ${attentionBar(counts.extension)}
        ${activeFilter !== "all" ? `<div class="result-bar">
          <span class="result-current">${filterLabel}<b>${shown.length}</b></span>
          <button type="button" class="btn small text" data-task-filter="all">Сбросить фильтр</button>
        </div>` : ""}
        ${registry(shown, false)}
      </div>`;
    }

    function servicePage() {
      const links = app.helpers.maintenanceIndex(app.db.tasks);
      const groups = new Map();
      for (const source of app.db.tasks) {
        const job = links.get(source.id);
        if (!source.serviceNeed || source.deletedAt || job?.status === "done") continue;
        if (!groups.has(source.objectId)) groups.set(source.objectId, []);
        groups.get(source.objectId).push({source, job});
      }
      const cards = [];
      for (const rows of groups.values()) {
        if (!rows.some(({source,job}) => app.helpers.matches(source) || (job && app.helpers.matches(job)))) continue;
        const first = rows[0].source;
        cards.push(`<section class="panel service-group" data-anchor="group-${esc(first.objectId)}">
          <header><span class="task-panel">${esc(taskPanel(first))}</span>
            <h2>${esc(taskAddress(first))}</h2><span class="archive-count">${rows.length}</span></header>
          ${rows.map(({source,job}) => `<article class="service-item" data-anchor="service-${esc(source.id)}">
            <div><strong>${esc(source.serviceNeed)}</strong>
              <button type="button" class="btn text small" data-act="details" data-id="${esc(source.id)}">Исходная задача · ${esc(fmt(source.completedAt))}</button>
            </div>
            ${job ? `<button type="button" class="btn secondary" data-act="details" data-id="${esc(job.id)}">В работе ${icon("chevron-right")}</button>`
              : `<button type="button" class="btn" data-act="service-create" data-id="${esc(source.id)}">${icon("plus")}Создать задачу</button>`}
          </article>`).join("")}
        </section>`);
      }
      return `<div class="task-board">${heading("Техобслуживание")}
        <div class="service-list">${cards.join("") || empty(groups.size ? "Ничего не найдено" : "Нет необходимых работ")}</div></div>`;
    }

    function archivePage() {
      const tasks = visible(true);
      const message = archiveRangeMessage();
      const count = `<span class="archive-count"><span class="sr-only">Всего задач: </span>${tasks.length}</span>`;
      return `<div class="task-board">
        ${heading("Архив", count)}
        ${archiveFilters()}
        ${message ? `<p class="form-message" role="status">${esc(message)}</p>` : registry(tasks, true)}
      </div>`;
    }

    function directoryRow(object) {
      const note = String(object.note || "").trim();
      const contact = primaryContact(normalizedContacts(object));
      const taskCount = app.helpers.taskCountForObject(object.id);
      return `<button type="button" class="directory-row" data-object="${esc(object.id)}">
        <span class="directory-panel">${esc(object.panel || "—")}</span>
        <span class="directory-location">
          <strong class="directory-address">${esc(object.address || object.name || "Адрес не указан")}</strong>
          ${note ? `<span class="directory-note" title="${esc(note)}">${esc(note)}</span>` : ""}
          ${object.deleted ? '<span class="directory-deleted">Удалён из справочника</span>' : ""}
        </span>
        <span class="directory-contact">${esc(contact?.phone || "—")}${contact?.name ? `<small>${esc(contact.name)}</small>` : ""}</span>
        <span class="directory-count" title="Задач по объекту">${icon("list")}<span class="sr-only">Задач по объекту: </span>${taskCount}</span>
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
      return `${heading("Справочник", actions)}
        <div class="directory-toolbar">
          <span class="directory-total">${objects.length} ${plural(objects.length, "объект", "объекта", "объектов")}${app.q ? ` по запросу «${esc(app.q)}»` : ""}</span>
          <label class="select-field"><span>Сортировка</span><select data-directory-sort aria-label="Сортировка объектов">
            <option value="panel" ${app.directorySort === "panel" ? "selected" : ""}>По номеру</option>
            <option value="address" ${app.directorySort === "address" ? "selected" : ""}>По адресу</option>
          </select></label>
        </div>
        ${rows.length
          ? `<div class="directory-registry">
              <div class="directory-head" aria-hidden="true"><span>Пультовый №</span><span>Адрес</span><span>Телефон</span><span>Задач</span></div>
              ${rows.map(directoryRow).join("")}
            </div>`
          : empty(app.q ? "Ничего не найдено" : "Справочник пуст", app.q ? "Попробуйте номер, адрес, контакт или прежний номер." : "")}
        ${pagination(Math.floor(app.directoryOffset / size), objects.length, size, "directory-page")}`;
    }

    function eventItem(event, withObject = false) {
      const object = app.db.objects.find((item) => item.id === event.objectId);
      return `<div class="timeline-item" data-anchor="event-${esc(event.id)}">
        <span class="timeline-marker" aria-hidden="true"></span>
        <div class="timeline-copy">
          <p>${esc(event.text)}</p>
          <time datetime="${esc(event.at)}">${withObject && object ? `${esc(object.address)} · ` : ""}${esc(fmt(event.at))}</time>
        </div>
      </div>`;
    }

    function historyTask(task) {
      const done = task.status === "done";
      return `<button type="button" class="history-task" data-act="details" data-id="${esc(task.id)}" aria-haspopup="dialog">
        ${statusBadges(task, done)}
        <span class="detail-fault"><strong>${task.serviceFor ? "Техобслуживание" : "Неисправность"}</strong>${esc(task.fault || "Неисправность не указана")}</span>
        ${done ? `<span class="detail-result"><strong>Что сделано</strong>${esc(task.result || "Результат не указан")}</span>` : ""}
        ${done && task.comment?.trim() ? `<span class="note-copy"><strong>Комментарий</strong>${esc(task.comment)}</span>` : ""}
        ${task.serviceNeed ? `<span class="note-copy"><strong>Техобслуживание</strong>${esc(task.serviceNeed)}</span>` : ""}
        <span class="history-task-foot">
          <span>Создана <time datetime="${esc(task.createdAt)}">${esc(fmtCompact(task.createdAt))}</time></span>
          ${done ? `<span>Закрыта <time datetime="${esc(task.completedAt)}">${esc(fmtCompact(task.completedAt))}</time></span>` : "<span>Активная задача</span>"}
        </span>
      </button>`;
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
              ${contact.phone ? `<div class="copy-row">
                <a class="phone-link" href="tel:${esc(dial)}">${icon("phone")}${esc(contact.phone)}</a>
                <button type="button" class="icon-btn" data-copy="${esc(contact.phone)}" aria-label="Скопировать номер ${esc(contact.phone)}" title="Скопировать номер телефона">${icon("copy")}</button>
              </div>` : '<span class="contact-no-phone">Телефон не указан</span>'}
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
      const previousNumbers = [...new Set((object.aliases || []).map((alias) => alias.number).filter(number => number && number !== object.panel))];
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
          <h1 class="task-panel task-panel--large" tabindex="-1" aria-label="Пульт ${esc(object.panel)}">${esc(object.panel)}</h1>
          ${app.role === "console" ? `<button type="button" class="btn secondary" data-act="edit-object" data-id="${esc(object.id)}">${icon("edit")}Редактировать</button>` : ""}
        </header>
        ${object.deleted ? '<div class="notice notice--warning">Запись удалена из справочника. История задач сохранена.</div>' : ""}
        <div class="object-layout">
          <section class="panel" data-anchor="panel-Адрес">
            <header class="panel-head"><h2>Адрес</h2></header>
            ${object.address ? `<p class="note-copy copy-row">
              <span>${esc(object.address)}</span>
              <button type="button" class="icon-btn" data-copy="${esc(object.address)}" aria-label="Скопировать адрес" title="Скопировать адрес">${icon("copy")}</button>
            </p>` : '<p class="muted-copy">Адрес не указан.</p>'}
          </section>
          <section class="panel" data-anchor="panel-Контакты">
            <header class="panel-head"><h2>Контакты</h2><span>${contacts.length}</span></header>
            ${contactCards(contacts)}
          </section>
          <section class="panel" data-anchor="panel-Примечание">
            <header class="panel-head"><h2>Примечание</h2></header>
            ${object.note ? `<p class="note-copy">${esc(object.note)}</p>` : '<p class="muted-copy">Примечание не заполнено.</p>'}
          </section>
          <section class="panel" data-anchor="panel-История пультовых номеров">
            <header class="panel-head"><h2>История пультовых номеров</h2></header>
            ${previousNumbers.length ? `<div class="number-list">${previousNumbers.map(number => `<div class="number-row"><span>${esc(number)}</span><small>прежний</small></div>`).join("")}</div>` : '<p class="muted-copy">Номер не менялся.</p>'}
          </section>
          ${changes.length ? `<details class="fold panel fold-panel"><summary>Журнал изменений <span>${changes.length}</span></summary><div class="timeline">${changes.map((event) => eventItem(event)).join("")}</div></details>` : ""}
          <section class="panel" data-anchor="panel-Сводка неисправностей">
            <header class="panel-head"><h2>Сводка неисправностей</h2></header>
            <div class="fault-list">${[...new Set([...faultSummaryDefaults, ...counts.keys()])].map((fault) => {
              const value = counts.get(fault) || 0;
              return `<div class="fault-row"><span>${esc(fault)}</span><span class="fault-track"><i style="width:${Math.round((value / maxCount) * 100)}%"></i></span><b>${value}</b></div>`;
            }).join("")}</div>
          </section>
          <section class="panel" data-anchor="panel-История задач">
            <header class="panel-head"><h2>История задач</h2><span>${tasks.length}</span></header>
            ${pageTasks.length ? `<div class="history-list">${pageTasks.map(historyTask).join("")}</div>` : empty("История пока пуста")}
            ${tasks.length > 50 ? `<div class="pagination">
              <button type="button" class="btn small secondary" data-object-history-page="prev" ${app.objectHistoryPage === 0 ? "disabled" : ""}>Назад</button>
              <span>Страница ${app.objectHistoryPage + 1} из ${totalPages}</span>
              <button type="button" class="btn small secondary" data-object-history-page="next" ${app.objectHistoryPage + 1 >= totalPages ? "disabled" : ""}>Далее</button>
            </div>` : ""}
          </section>
        </div>`;
    }

    function toggleRow(title, attribute, checked) {
      return settingRow(title, `<label class="switch"><input type="checkbox" aria-label="${title}" ${attribute} ${checked ? "checked" : ""}><span class="switch-track" aria-hidden="true"></span></label>`);
    }

    function settingRow(title, control, value = "") {
      return `<div class="setting-row" data-anchor="setting-${esc(title)}"><div class="setting-copy"><h3>${title}</h3>${value ? `<p>${value}</p>` : ""}</div><div class="setting-control">${control}</div></div>`;
    }

    function settingsGroup(title, rows) {
      return `<section class="settings-group"><header><h2>${title}</h2></header><div class="settings-rows">${rows}</div></section>`;
    }

    function settingsPage() {
      const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      const appearance = [
        settingRow(
          "Тема",
          `<div class="segmented" role="group" aria-label="Цветовая тема">
            <button type="button" class="segmented-option${theme === "light" ? " is-active" : ""}" data-theme-choice="light" aria-pressed="${theme === "light"}">${icon("sun")}Светлая</button>
            <button type="button" class="segmented-option${theme === "dark" ? " is-active" : ""}" data-theme-choice="dark" aria-pressed="${theme === "dark"}">${icon("moon")}Тёмная</button>
          </div>`
        ),
        settingRow(
          "Масштаб интерфейса",
          `<div class="stepper" role="group" aria-label="Масштаб интерфейса">
            <button type="button" class="icon-btn" data-scale="down" aria-label="Уменьшить масштаб на 10%" ${app.uiScale <= 0.5 ? "disabled" : ""}>−</button>
            <output class="stepper-value" aria-live="polite">${Math.round(app.uiScale * 100)}%</output>
            <button type="button" class="icon-btn" data-scale="up" aria-label="Увеличить масштаб на 10%" ${app.uiScale >= 2 ? "disabled" : ""}>+</button>
            <button type="button" class="icon-btn" data-scale="reset" title="Сбросить масштаб" aria-label="Сбросить масштаб до 100%" ${app.uiScale === 1 ? "disabled" : ""}>${icon("refresh")}</button>
          </div>`
        )
      ].join("");

      const taskRows = app.role === "console"
        ? [
            toggleRow("Срочные задачи", 'data-feature-toggle="smena.urgentTasks.v1"', app.helpers.urgentTasksEnabled()),
            toggleRow("Срок выполнения", 'data-feature-toggle="smena.deadlines.v1"', app.helpers.deadlinesEnabled())
          ].join("")
        : "";

      const session = settingRow(
        app.role === "console" ? "Пульт" : "Техник",
        `<button type="button" class="btn secondary" data-act="logout-app">${icon("log-out")}Выйти</button>`,
        app.staffName && app.staffName.trim() !== "Смена" ? esc(app.staffName) : ""
      );
      const backup = settingRow(
        "Резервная копия",
        `<button type="button" class="btn secondary" data-act="backup">${icon("download")}${app.role === "console" ? "Импорт и экспорт" : "Экспорт"}</button>`
      );
      const danger = app.role === "console"
        ? settingRow(
            "Корзина",
            `<button type="button" class="btn secondary" data-act="open-trash">${icon("trash")}Открыть</button>`,
            `${app.helpers.allTrash().length} ${plural(app.helpers.allTrash().length, "задача", "задачи", "задач")} · 30 дней`
          ) +
          settingRow(
            "Сброс на устройстве",
            `<button type="button" class="btn danger-outline" data-act="reset-all">Сбросить</button>`
          )
        : "";

      return `${heading("Настройки")}
        <div class="settings-layout">
          ${settingsGroup("Внешний вид", appearance)}
          ${taskRows ? settingsGroup("Новые задачи", taskRows) : ""}
          ${settingsGroup("Данные и обслуживание", backup + danger)}
          ${settingsGroup("Сеанс", session)}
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
        actions.push(`<button type="button" class="btn secondary" data-act="undo-take" data-id="${esc(task.id)}">Отменить взятие</button>`);
      } else if (app.role === "console" && task.status !== "done") {
        if (pending) actions.push(`<button type="button" class="btn" data-act="review" data-id="${esc(task.id)}">${icon("clock")}Рассмотреть продление</button>`);
        actions.push(`<button type="button" class="btn${pending ? " secondary" : ""}" data-act="finish" data-id="${esc(task.id)}">Завершить с пульта</button>`);
      }
      if (object) actions.push(`<button type="button" class="btn secondary" data-act="object-history" data-id="${esc(task.id)}">История объекта</button>`);
      if (app.role === "console" && !task.serviceNeed) actions.push(`<button type="button" class="btn danger-outline" data-act="trash-task" data-id="${esc(task.id)}">В корзину</button>`);
      const grid = app.role === "tech" && task.status === "work" && actions.length === 4;
      return `<div class="task-detail-actions${grid ? " tech-actions" : ""}">${actions.join("")}</div>`;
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
      const linked = task.serviceNeed && app.helpers.maintenanceIndex(app.db.tasks).get(task.id);
      const pendingService = task.serviceNeed && linked?.status !== "done";
      const content = `
        <div class="detail-body">
          <div class="detail-address-row">
            <span>${esc(address)}</span>
            <button type="button" class="icon-btn" data-copy="${esc(address)}" aria-label="Скопировать адрес" title="Скопировать адрес">${icon("copy")}</button>
          </div>
          <div class="detail-fault"><h3>${task.serviceFor ? "Техобслуживание" : "Неисправность"}</h3>${esc(task.fault || "Неисправность не указана")}</div>
          ${done ? `<div class="detail-result"><h3>Что сделано</h3>${esc(task.result || "Результат не указан")}</div>` : ""}
          ${done && task.comment ? `<section class="detail-section"><h3>Комментарий</h3><p class="note-copy">${esc(task.comment)}</p></section>` : ""}
          ${task.serviceNeed ? `<section class="detail-section"><h3>Техобслуживание</h3><p class="note-copy">${esc(task.serviceNeed)}</p>
            ${linked ? `<button class="btn secondary small" data-act="details" data-id="${esc(linked.id)}">${pendingService ? "В работе" : "Выполненная работа"}</button>` : ""}</section>` : ""}
          ${task.serviceFor ? `<button class="btn secondary small" data-act="details" data-id="${esc(task.serviceFor)}">Исходная задача</button>` : ""}
          ${pending ? `<div class="request-banner">
            <div class="request-copy"><span class="badge badge--warning">${icon("clock")}Запрос продления</span>
              <strong>${extension.hours ? `Техник просит +${extension.hours} ч` : "Техник просит снять срок"}</strong>
              ${extension.comment ? `<p>${esc(extension.comment)}</p>` : ""}
            </div>
            ${app.role === "tech" ? '<span class="request-wait">Ожидает пульта</span>' : ""}
          </div>` : ""}
          <div class="fact-grid">
            ${fact("Создана", esc(fmt(task.createdAt)))}
            ${fact("Взята", task.takenAt ? esc(fmt(task.takenAt)) : done ? "Нет данных" : "Ещё не взята")}
            ${fact("Статус", done ? "Завершена" : task.status === "work" ? "В работе" : "Ожидает техника")}
            ${done ? fact("Закрыта", esc(fmt(task.completedAt))) : ""}
            ${task.dueAt
              ? fact("Срок", esc(fmt(task.dueAt)), done ? "" : `<span class="task-due is-${due.kind}">${esc(due.label)}</span>`)
              : !done && urgentTasksEnabled() ? fact("Срок", "Без срока") : ""}
          </div>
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
        badges: !done && task.urgent ? `<span class="badges">${badge("Срочно", "danger")}</span>` : "",
        kicker: pendingService || task.serviceFor ? "Техобслуживание" : done ? "Архив" : "Задача",
        title: `Пульт ${panel}`,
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
      archivePage, servicePage,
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
