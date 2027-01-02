(() => {
  "use strict";

  const root = document.documentElement;
  const body = document.body;
  const gate = document.getElementById("role-gate");
  const shell = document.querySelector(".shell");
  const themeButtons = Array.from(document.querySelectorAll("[data-theme-toggle]"));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ------------------------------------------------------------------ theme */

  function effectiveTheme() {
    return root.dataset.theme === "dark" ? "dark" : "light";
  }

  function syncTheme() {
    const dark = effectiveTheme() === "dark";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(root).getPropertyValue("--canvas").trim());
    themeButtons.forEach((button) => {
      button.setAttribute("aria-label", dark ? "Включить светлую тему" : "Включить тёмную тему");
      button.setAttribute("title", dark ? "Светлая тема" : "Тёмная тема");
    });
    document.querySelectorAll("[data-theme-choice]").forEach((button) => {
      const active = button.dataset.themeChoice === (dark ? "dark" : "light");
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function setTheme(mode) {
    if (mode !== "light" && mode !== "dark") return;
    root.dataset.theme = mode;
    try {
      localStorage.setItem("smena.theme.v1", mode);
    } catch (e) {}
    syncTheme();
  }

  themeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setTheme(effectiveTheme() === "dark" ? "light" : "dark");
    });
  });

  document.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-theme-choice]");
    if (choice) {
      setTheme(choice.dataset.themeChoice);
      return;
    }
    if (event.target.closest("[data-settings-theme]")) setTheme(effectiveTheme() === "dark" ? "light" : "dark");
  });

  const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
  darkMedia.addEventListener("change", (event) => {
    let stored = null;
    try {
      stored = localStorage.getItem("smena.theme.v1");
    } catch (e) {}
    if (!stored) {
      root.dataset.theme = event.matches ? "dark" : "light";
      syncTheme();
    }
  });

  syncTheme();

  /* ------------------------------------------------------------- sidebar */

  const sideToggle = document.querySelector("[data-side-toggle]");

  function sidebarIsCompact() {
    return root.dataset.sidebar === "compact";
  }

  function syncSidebar() {
    const compact = sidebarIsCompact();
    if (!sideToggle) return;
    sideToggle.setAttribute("aria-expanded", String(!compact));
    sideToggle.setAttribute("aria-label", compact ? "Развернуть меню" : "Свернуть меню");
    sideToggle.title = compact ? "Развернуть меню" : "Свернуть меню";
    const label = sideToggle.querySelector("span");
    if (label) label.textContent = compact ? "Развернуть" : "Свернуть";
  }

  sideToggle?.addEventListener("click", () => {
    const compact = !sidebarIsCompact();
    if (compact) {
      root.dataset.sidebar = "compact";
    } else {
      delete root.dataset.sidebar;
    }
    try {
      localStorage.setItem("smena.sidebar.v1", compact ? "compact" : "full");
    } catch (e) {}
    syncSidebar();
  });

  syncSidebar();

  const nav = document.getElementById("nav");

  function syncNavTitles() {
    if (!nav) return;
    nav.querySelectorAll(".nav").forEach((button) => {
      const label = button.querySelector(".nav-label")?.textContent.trim();
      if (label) {
        button.title = label;
        if (!button.getAttribute("aria-label")) button.setAttribute("aria-label", label);
      }
    });
    nav.querySelectorAll("[aria-current]").forEach((item) => item.removeAttribute("aria-current"));
    nav.querySelector(".nav.is-active")?.setAttribute("aria-current", "page");
  }

  if (nav) {
    new MutationObserver(syncNavTitles).observe(nav, { childList: true, subtree: true });
    syncNavTitles();
  }

  /* ------------------------------------------------------------------ gate */

  const loginClock = document.getElementById("login-clock");
  const loginDate = document.getElementById("login-date");
  const loginTime = document.getElementById("login-time");
  const dateFormat = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
  const timeFormat = new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  });
  let clockTimer;
  function syncLoginClock() {
    clearTimeout(clockTimer);
    if (document.hidden || (root.dataset.locked !== "on" && !gateIsOpen())) return;
    const now = new Date();
    const date = dateFormat.format(now);
    const label = date.charAt(0).toUpperCase() + date.slice(1);
    if (loginDate.textContent !== label) loginDate.textContent = label;
    loginTime.textContent = timeFormat.format(now);
    loginClock.dateTime = now.toISOString();
    clockTimer = setTimeout(syncLoginClock, 1000 - now.getMilliseconds());
  }
  document.addEventListener("visibilitychange", syncLoginClock);
  window.addEventListener("pageshow", syncLoginClock);

  function gateIsOpen() {
    return root.dataset.gate === "on" && root.dataset.locked !== "on";
  }

  function closeGate() {
    root.dataset.gate = "off";
    clearTimeout(clockTimer);
    if (shell) shell.inert = false;
    body.classList.remove("gate-open");
    gate?.setAttribute("aria-hidden", "true");
  }

  function chooseRole(role) {
    if (role !== "console" && role !== "tech") return;
    const appRole = document.querySelector(`.role[data-role="${role}"]`);
    if (appRole) appRole.click();
    closeGate();
    window.scrollTo({ top: 0, behavior: "auto" });
    requestAnimationFrame(() => {
      const heading = document.querySelector("#view h1");
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    });
  }

  function syncAuthGate() {
    syncLoginClock();
    const locked = root.dataset.locked === "on";
    const roleChoiceOpen = root.dataset.gate === "on";
    if (shell) shell.inert = locked || roleChoiceOpen;
    gate?.setAttribute("aria-hidden", locked || !roleChoiceOpen ? "true" : "false");
    body.classList.toggle("gate-open", locked || roleChoiceOpen);
    if (!locked && roleChoiceOpen) {
      requestAnimationFrame(() => gate?.querySelector("[data-gate-role]")?.focus({ preventScroll: true }));
    }
  }

  syncAuthGate();
  window.addEventListener("smena:unlocked", syncAuthGate);
  window.addEventListener("smena:locked", syncAuthGate);
  gate?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-gate-role]");
    if (!button) return;
    chooseRole(button.dataset.gateRole);
  });

  document.addEventListener("keydown", (event) => {
    if (!gateIsOpen()) return;
    if (event.target.closest("input, textarea, select")) return;
    if (event.key === "1") {
      event.preventDefault();
      chooseRole("console");
    } else if (event.key === "2") {
      event.preventDefault();
      chooseRole("tech");
    }
  });

  /* --------------------------------------------------------------- dialog */

  const modal = document.getElementById("modal");
  // Fixed descendants of a zoomed body use logical CSS pixels.

  function fitDialogs() {
    const viewport = window.visualViewport;
    const zoom = Number(body.style.zoom) || 1;
    const height = (viewport?.height || innerHeight) / zoom;
    for (const dialog of document.querySelectorAll("dialog")) {
      dialog.style.setProperty("--visible-w", (viewport?.width || innerWidth) / zoom + "px");
      dialog.style.setProperty("--visible-h", height + "px");
      dialog.style.setProperty("--visible-x", (viewport?.offsetLeft || 0) / zoom + "px");
      dialog.style.setProperty("--visible-y", (viewport?.offsetTop || 0) / zoom + "px");
      dialog.toggleAttribute("data-short", height < 480);
    }

  }
  window.visualViewport?.addEventListener("resize", fitDialogs);
  window.visualViewport?.addEventListener("scroll", fitDialogs);
  window.addEventListener("resize", fitDialogs);
  for (const dialog of document.querySelectorAll("dialog")) {
    dialog.addEventListener("beforetoggle", fitDialogs);
  }
  new MutationObserver(fitDialogs).observe(body,{attributes:true,attributeFilter:["style"]});
  fitDialogs();

  // Wait for the dialog's actual layout after the keyboard changes the viewport.
  const heights=new WeakMap();
  const resizeDialog=new ResizeObserver(entries=>{
    for(const {target:dialog,contentRect} of entries){
      const previous=heights.get(dialog);
      heights.set(dialog,contentRect.height);
      const field=document.activeElement;
      if(!dialog.open || !(previous>contentRect.height) || !dialog.contains(field) ||
         !field.matches("input,textarea,select")) continue;
      const scroller=dialog.hasAttribute("data-short") ? dialog : field.closest(".modal-body") || dialog;
      const bounds=scroller.getBoundingClientRect(), rect=field.getBoundingClientRect();
      if(rect.bottom>bounds.bottom || rect.top<bounds.top)
        scroller.scrollTop+=(rect.top-bounds.top-12)/(Number(body.style.zoom)||1);
    }
  });
  document.querySelectorAll("dialog").forEach(dialog=>resizeDialog.observe(dialog));

  function focusDialog() {
    if (!modal?.open) return;
    const target = modal.querySelector(
      "#body input:not([type=hidden]):not([disabled]), #body select:not([disabled]), #body textarea:not([disabled])"
    );
    (target || modal.querySelector("#body .btn") || modal.querySelector("#close"))?.focus({ preventScroll: true });
  }

  modal?.addEventListener("toggle", () => {
    if (modal.open) {
      requestAnimationFrame(focusDialog);
    }
  });

  const keyDialog = document.getElementById("key-dialog");
  keyDialog?.addEventListener("toggle", () => {
    if (keyDialog.open) requestAnimationFrame(() => document.getElementById("copy-password")?.focus());
  });

  /* ---------------------------------------------------------- keyboard / TV */

  function isTypingTarget(target) {
    return target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
  }

  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    const search = document.querySelector(".search:not([hidden]) #search");
    if (search && (event.ctrlKey || event.metaKey) && key === "k") {
      event.preventDefault();
      if (modal?.open || gateIsOpen() || root.dataset.locked === "on") return;
      search.focus();
      search.select();
      return;
    }
    if (event.key === "/" && !isTypingTarget(event.target) && !modal?.open && !gateIsOpen() && root.dataset.locked !== "on") {
      if (search) {
        event.preventDefault();
        search.focus();
      }
      return;
    }
    if (event.key === "Escape") {
      if (keyDialog?.open || modal?.open) return;
      if (document.activeElement?.id === "search" && document.getElementById("search")?.value) {
        document.getElementById("search").value = "";
        document.getElementById("search").dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });

  /* ------------------------------------------------------------------ misc */

  const main = document.getElementById("main-content");

  function syncBusyState() {
    const busy = root.dataset.busy === "true";
    if (main) main.setAttribute("aria-busy", String(busy));
    document.getElementById("refresh-view")?.classList.toggle("is-active", busy);
  }

  new MutationObserver(syncBusyState).observe(root, { attributes: true, attributeFilter: ["data-busy"] });
  syncBusyState();

  document.addEventListener("click", (event) => {
    const navigatorTarget = event.target.closest(".nav[data-page], [data-object], [data-act='back']");
    if (!navigatorTarget) return;
    requestAnimationFrame(() => {
      const heading = document.querySelector("#view h1");
      if (!heading) return;
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    });
  });

  document.querySelectorAll(".brand").forEach((brand) => {
    brand.addEventListener("click", (event) => {
      if (brand.getAttribute("href") === "#") event.preventDefault();
    });
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 980 && gateIsOpen()) return;
    if (window.innerWidth <= 980 && root.dataset.sidebar === "compact") {
      delete root.dataset.sidebar;
      syncSidebar();
    }
  });

  if (reduceMotion.matches) root.dataset.reduceMotion = "on";
  reduceMotion.addEventListener?.("change", (event) => {
    if (event.matches) root.dataset.reduceMotion = "on";
    else delete root.dataset.reduceMotion;
  });
})();
