(() => {
  "use strict";

  const root = document.documentElement;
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
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      dark ? "#0E1110" : "#F1EEE7"
    );
    themeButtons.forEach((button) => {
      button.setAttribute("aria-label", dark ? "Включить светлую тему" : "Включить тёмную тему");
      button.setAttribute("title", dark ? "Светлая тема" : "Тёмная тема");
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
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-settings-theme]")) setTheme(effectiveTheme() === "dark" ? "light" : "dark");
  });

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
      const label = button.querySelector(".navlabel")?.textContent.trim();
      if (label) button.title = label;
    });
  }

  if (nav) {
    new MutationObserver(syncNavTitles).observe(nav, { childList: true, subtree: true });
    syncNavTitles();
  }

  /* ------------------------------------------------------------------ gate */

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function fillGateDate() {
    const now = new Date();
    const short = `${pad(now.getDate())}.${pad(now.getMonth() + 1)}`;
    const long = new Intl.DateTimeFormat("ru-RU", {
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(now);
    const date = document.getElementById("gate-date");
    const longDate = document.getElementById("gate-longdate");
    if (date) date.textContent = short;
    if (longDate) longDate.textContent = long.charAt(0).toUpperCase() + long.slice(1);
  }

  function gateIsOpen() {
    return root.dataset.gate === "on" && root.dataset.locked !== "on";
  }

  function closeGate() {
    root.dataset.gate = "off";
    if (shell) shell.inert = false;
    document.body.classList.remove("gate-open");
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

  if (gateIsOpen()) {
    fillGateDate();
    document.body.classList.add("gate-open");
    if (shell) shell.inert = true;
    gate?.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => {
      gate?.querySelector("[data-gate-role]")?.focus({ preventScroll: true });
    });
  } else {
    gate?.setAttribute("aria-hidden", "true");
    if (shell) shell.inert = false;
  }

  function syncAuthGate() {
    const locked = root.dataset.locked === "on";
    const roleChoiceOpen = root.dataset.gate === "on";
    if (shell) shell.inert = locked || roleChoiceOpen;
    gate?.setAttribute("aria-hidden", locked || !roleChoiceOpen ? "true" : "false");
    if (locked || roleChoiceOpen) document.body.classList.add("gate-open");
    else document.body.classList.remove("gate-open");
    if (!locked && roleChoiceOpen) {
      fillGateDate();
      requestAnimationFrame(() => gate?.querySelector("[data-gate-role]")?.focus({ preventScroll: true }));
    }
  }

  window.addEventListener("smena:unlocked", syncAuthGate);
  window.addEventListener("smena:locked", syncAuthGate);
  gate?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-gate-role]");
    if (!button) return;
    chooseRole(button.dataset.gateRole);
  });

  document.addEventListener("keydown", (event) => {
    if (!gateIsOpen()) return;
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

  function focusDialog() {
    if (!modal?.open) return;
    const target = modal.querySelector(
      "#body input:not([type=hidden]):not([disabled]), #body select:not([disabled]), #body textarea:not([disabled])"
    );
    (target || modal.querySelector("#close"))?.focus({ preventScroll: true });
  }

  modal?.addEventListener("toggle", () => {
    if (modal.open) requestAnimationFrame(focusDialog);
  });

  /* ---------------------------------------------------------- keyboard / TV */

  function visibleFocusable() {
    return Array.from(
      document.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]')
    ).filter((element) => {
      if (element.closest(".role-gate") && !gateIsOpen()) return false;
      if (element.closest(".svg-sprite")) return false;
      const style = window.getComputedStyle(element);
      if (style.visibility === "hidden" || style.display === "none") return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 1 && rect.height > 1;
    });
  }

  function directionalNext(current, direction, nodes) {
    const rect = current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let best = null;
    let bestScore = Infinity;

    nodes.forEach((node) => {
      if (node === current) return;
      const other = node.getBoundingClientRect();
      const x = other.left + other.width / 2;
      const y = other.top + other.height / 2;
      const dx = x - cx;
      const dy = y - cy;
      let primary;
      let secondary;

      if (direction === "ArrowRight") {
        if (dx < 8) return;
        primary = dx;
        secondary = Math.abs(dy);
      } else if (direction === "ArrowLeft") {
        if (dx > -8) return;
        primary = -dx;
        secondary = Math.abs(dy);
      } else if (direction === "ArrowDown") {
        if (dy < 8) return;
        primary = dy;
        secondary = Math.abs(dx);
      } else {
        if (dy > -8) return;
        primary = -dy;
        secondary = Math.abs(dx);
      }

      const score = primary + secondary * (direction === "ArrowLeft" || direction === "ArrowRight" ? 1.2 : 0.4);
      if (score < bestScore) {
        bestScore = score;
        best = node;
      }
    });

    return best;
  }

  document.addEventListener("keydown", (event) => {
    if (window.innerWidth < 1600) return;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    if (modal?.open || gateIsOpen()) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    const nodes = visibleFocusable();
    if (!nodes.length) return;
    const active = document.activeElement;
    let next = null;

    if (!active || active === document.body || !nodes.includes(active)) {
      next = document.querySelector("#view .btn, #nav .nav") || nodes[0];
    } else {
      next = directionalNext(active, event.key, nodes);
    }

    if (next) {
      event.preventDefault();
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
    }
  });

  /* ------------------------------------------------------------------ misc */

  const view = document.getElementById("view");

  function enhanceObjectCards() {
    if (!view) return;
    view.querySelectorAll(".object").forEach((card) => {
      if (card.dataset.keyboardReady === "1") return;
      card.dataset.keyboardReady = "1";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
    });
  }

  if (view) {
    new MutationObserver(enhanceObjectCards).observe(view, { childList: true, subtree: true });
    enhanceObjectCards();
    view.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest(".object");
      if (!card || event.target !== card) return;
      event.preventDefault();
      card.click();
    });
  }

  document.addEventListener("click", (event) => {
    const navigatorTarget = event.target.closest("[data-page], [data-object], [data-act='back']");
    if (!navigatorTarget) return;
    requestAnimationFrame(() => {
      const heading = document.querySelector("#view h1");
      if (!heading) return;
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal?.open) {
      // Native dialog already handles Escape; this keeps focus predictable.
      return;
    }
  });

  document.querySelectorAll(".brand, .mobile-brand").forEach((brand) => {
    brand.addEventListener("click", (event) => {
      if (brand.getAttribute("href") === "#") event.preventDefault();
    });
  });
})();
