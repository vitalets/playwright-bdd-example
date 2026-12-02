/** playwright-presenter v0.1.0 (MIT). */
async (page) => {
"use strict";
var __presenter = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/index.ts
  var index_exports = {};
  __export(index_exports, {
    Presenter: () => Presenter
  });

  // src/options.ts
  var DEFAULT_FONT = "system-ui, Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif";
  var DEFAULTS = {
    highlight: { caption: "#facc15", fill: "rgba(250, 204, 21, .38)" },
    error: { caption: "#f87171", fill: "rgba(248, 113, 113, .38)" },
    ripple: void 0,
    font: DEFAULT_FONT,
    moveMs: 800,
    fadeMs: 450,
    timeout: 2e4,
    startPauseMs: 500,
    enabled: "auto"
  };
  function resolveOptions(base, options) {
    const defined = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== void 0));
    const { colors, ...rest } = options;
    return {
      ...base,
      ...defined(rest),
      highlight: { ...base.highlight, ...defined(colors?.highlight) },
      error: { ...base.error, ...defined(colors?.error) },
      ripple: colors?.ripple ?? base.ripple
    };
  }

  // src/utils.ts
  var plural = (n, word) => `${n} ${word}${n === 1 ? "" : word.endsWith("h") ? "es" : "s"}`;
  function escapeHtml(text) {
    return text.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c] ?? c);
  }
  async function disposeOverlay(overlay) {
    if (overlay) await overlay.dispose().catch(() => {
    });
  }

  // src/caption.ts
  var CAPTION_ROOM = 72;
  var CAPTION_HEIGHT = 44;
  function holdTime(caption) {
    return caption ? Math.min(6500, Math.max(2800, 1500 + 70 * caption.length)) : 1800;
  }
  function captionPlacement(captionLength, boxes, { width, height }, inset) {
    const top = Math.min(...boxes.map((b) => b.y));
    const bottom = Math.max(...boxes.map((b) => b.y + b.height));
    const left = Math.min(...boxes.map((b) => b.x));
    const right = Math.max(...boxes.map((b) => b.x + b.width));
    const maxWidth = Math.min(640, width - 32);
    const w = Math.min(maxWidth, captionLength * 11 + 32);
    const h = CAPTION_HEIGHT;
    const gap = 12;
    const clampX = (x) => Math.max(16, Math.min(x, width - w - 16));
    const clampY = (y) => Math.max(inset + 8, Math.min(y, height - h - 8));
    const fitsX = (x) => x >= 16 && x + w <= width - 16;
    const inside = {
      x: (left + right - w) / 2,
      y: (top + bottom - h) / 2,
      fits: bottom - top >= 4 * h && right - left >= w + 96,
      where: "inside"
    };
    const above = { x: clampX(left), y: top - gap - h, fits: top - gap - h >= inset + 8, where: "above" };
    const others = [
      { x: right + gap, y: clampY(top), fits: fitsX(right + gap), where: "right" },
      { x: clampX(left), y: bottom + gap, fits: bottom + gap + h <= height - 8, where: "below" },
      { x: left - gap - w, y: clampY(top), fits: fitsX(left - gap - w), where: "left" }
    ];
    const fallback = { x: (width - w) / 2, y: height - h - 24, fits: true, where: "bottom" };
    const spot = above.fits ? above : inside.fits ? inside : others.find((c) => c.fits) ?? fallback;
    return {
      x: spot.x,
      y: spot.y,
      width: w,
      height: h,
      maxWidth,
      center: { x: spot.x + w / 2, y: spot.y + h / 2 },
      where: spot.where
    };
  }
  function fadedHtml(id, html, ms, fadeMs) {
    const fade = Math.min(50, fadeMs / ms * 100).toFixed(2);
    const fadeEnd = (100 - Number(fade)).toFixed(2);
    return `<style>@keyframes ${id} { 0% { opacity: 0; } ${fade}% { opacity: 1; } ${fadeEnd}% { opacity: 1; } 100% { opacity: 0; } }@keyframes ${id}-rise { from { translate: 0 8px; } to { translate: 0 0; } }.${id}-rise { animation: ${id}-rise ${fadeMs}ms ease-out both; }</style><div style="animation: ${id} ${ms}ms linear both">${html}</div>`;
  }
  function captionHtml(caption, spot, palette, font, riseClass) {
    const style = `position:absolute; padding:8px 16px; font:600 20px/28px ${font}; border-radius:8px; box-shadow:0 2px 8px rgba(0,0,0,.3); max-width:${spot.maxWidth}px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; background:${palette.caption}; color:#111827;`;
    return `<div class="${riseClass}" style="${style} left:${spot.x}px; top:${spot.y}px">${escapeHtml(caption)}</div>`;
  }
  async function captionFont(presenterPage) {
    const site = await presenterPage.page.evaluate(() => getComputedStyle(document.body).fontFamily).then((font) => font ? `${font.replace(/"/g, "'")}, ` : "").catch(() => "");
    return site + presenterPage.options.font;
  }
  async function showCaption(presenterPage, caption, boxes, colors, ms) {
    const spot = captionPlacement(caption.length, boxes, await presenterPage.viewport(), await presenterPage.topInset());
    const font = await captionFont(presenterPage);
    const id = presenterPage.nextId("fade");
    const html = captionHtml(caption, spot, colors, font, `${id}-rise`);
    const overlay = await presenterPage.show(fadedHtml(id, html, ms, presenterPage.options.fadeMs));
    presenterPage.removeAfter(overlay, ms);
  }

  // src/scrolling.ts
  var END_GAP = 72;
  var SCROLL_MARGIN = 16;
  var POINTER_MARGIN = 48;
  function scrollDeltaForArea(area, height, inset, captionRoom) {
    if (area.y >= inset && area.y + area.height <= height - END_GAP) return 0;
    if (area.height > height - inset - captionRoom - END_GAP) return area.y - inset - SCROLL_MARGIN;
    if (area.y + area.height > height - END_GAP) return area.y + area.height - height + END_GAP;
    return area.y - inset - captionRoom;
  }
  function scrollDeltaForBox(box, height, inset) {
    if (box.y >= inset && box.y + box.height <= height) return 0;
    if (box.height > height - inset - CAPTION_ROOM - POINTER_MARGIN) return box.y + box.height / 2 - (inset + height) / 2;
    if (box.y + box.height > height) return box.y + box.height - height + POINTER_MARGIN;
    return box.y - inset - CAPTION_ROOM;
  }
  async function scrollAlong(presenterPage, args) {
    await presenterPage.page.evaluate(
      ({ scroll0, maxScroll, ms, area, height, endGap }) => new Promise((resolve) => {
        const start = performance.now();
        const frame = (now) => {
          const t = Math.max(0, Math.min(1, (now - start) / ms));
          const yInPage = scroll0 + area.y + area.height * (1 - (1 - t) ** 3);
          const scroll = Math.min(maxScroll, Math.max(scroll0, yInPage - height + endGap));
          window.scrollTo({ top: scroll, behavior: "instant" });
          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        };
        requestAnimationFrame(frame);
      }),
      { ...args, endGap: END_GAP }
    );
  }
  var getScrollY = (presenterPage) => presenterPage.page.evaluate(() => window.scrollY);
  async function smoothScrollBy(presenterPage, delta) {
    const before = await getScrollY(presenterPage);
    await presenterPage.page.evaluate((d) => {
      window.scrollBy({ top: d, behavior: "smooth" });
    }, delta);
    await presenterPage.wait(900);
    return await getScrollY(presenterPage) - before;
  }
  async function isPositionFixed(locator) {
    return await locator.evaluateAll(
      (elements) => elements.length > 0 && elements.every((el) => {
        for (let a = el; a; a = a.parentElement)
          if (getComputedStyle(a).position === "fixed") return true;
        return false;
      })
    );
  }
  async function scrollTo(presenterPage, locator, method) {
    if (await isPositionFixed(locator)) return;
    const box = await locator.boundingBox();
    if (!box) throw new Error(`${method}: ${locator.toString()} has no bounding box`);
    const delta = scrollDeltaForBox(box, (await presenterPage.viewport()).height, await presenterPage.topInset());
    if (delta) await smoothScrollBy(presenterPage, delta);
  }
  async function scrollToArea(presenterPage, area, captionRoom, positionFixed) {
    if (positionFixed) return area;
    const delta = scrollDeltaForArea(
      area,
      (await presenterPage.viewport()).height,
      await presenterPage.topInset(),
      captionRoom
    );
    if (!delta) return area;
    const scrolled = await smoothScrollBy(presenterPage, delta);
    return { ...area, y: area.y - scrolled };
  }

  // src/cursor.ts
  var HAND_HOTSPOT = [12, 3];
  var HAND_SVG = '<svg style="position:static; width:30px; height:30px; overflow:visible" viewBox="0 0 24 24" fill="white" stroke="black" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 4a1.5 1.5 0 0 1 3 0v6.3a1.5 1.5 0 0 1 3 .2a1.5 1.5 0 0 1 3 .3a1.5 1.5 0 0 1 3 .5V16c0 3.5-2.5 6-6 6h-2.2c-1.9 0-3.2-.7-4.4-1.9L3.9 16.1a1.4 1.4 0 0 1 2-2L8.5 16.5Z"/><path d="M11.5 10.3V13M14.5 10.5V13M17.5 10.8V13"/></svg>';
  function cursorHtml(x, y, animation = "") {
    return `<div style="position:absolute; left:${x - HAND_HOTSPOT[0]}px; top:${y - HAND_HOTSPOT[1]}px; ${animation}">${HAND_SVG}</div>`;
  }
  function moveHtml(id, from, to, ms) {
    return `<style>@keyframes ${id} { from { transform: translate(${from.x - to.x}px, ${from.y - to.y}px); } to { transform: none; } }</style>` + cursorHtml(to.x, to.y, `animation: ${id} ${ms}ms cubic-bezier(.5, 0, .3, 1) both;`);
  }
  function rippleHtml(id, x, y, color) {
    return `<style>@keyframes ${id} { from { transform: scale(.2); opacity: .9; } to { transform: scale(1); opacity: 0; } }</style><div style="position:absolute; left:${x - 28}px; top:${y - 28}px; width:56px; height:56px; border-radius:50%; background:${color}; animation:${id} 800ms ease-out both"></div>`;
  }
  var Cursor = class {
    #x = 0;
    #y = 0;
    #overlay = null;
    #presenterPage;
    constructor(presenterPage) {
      this.#presenterPage = presenterPage;
    }
    /** Where the fingertip is, or `undefined` when the pointer isn't on screen. */
    get position() {
      return this.#overlay ? { x: this.#x, y: this.#y } : void 0;
    }
    /** Shows the pointer at `at`, kept inside the viewport, or at its center, unless it's already on screen. */
    async show(at) {
      const presenterPage = this.#presenterPage;
      if (this.#overlay || presenterPage.disposed) return;
      const { width, height } = await presenterPage.viewport();
      if (at) this.#setPosition(Math.min(Math.max(at.x, 0), width), Math.min(Math.max(at.y, 0), height));
      else this.#setPosition(width / 2, height / 2);
      this.#overlay = await presenterPage.show(cursorHtml(this.#x, this.#y));
    }
    /** Removes the pointer from the screen; the next `show()` brings it back. */
    async hide() {
      const overlay = this.#overlay;
      this.#overlay = null;
      await disposeOverlay(overlay);
    }
    /** Draws the pointer at (x, y) right away, replacing the one on screen, if any. */
    async drawAt(x, y) {
      const previous = this.#overlay;
      this.#overlay = await this.#presenterPage.show(cursorHtml(x, y));
      this.#setPosition(x, y);
      await disposeOverlay(previous);
    }
    async moveTo(x, y) {
      const presenterPage = this.#presenterPage;
      const { options } = presenterPage;
      await this.show();
      const from = { x: this.#x, y: this.#y };
      const moving = await presenterPage.show(moveHtml(presenterPage.nextId("move"), from, { x, y }, options.moveMs));
      await disposeOverlay(this.#overlay);
      await presenterPage.wait(options.moveMs);
      this.#overlay = await presenterPage.show(cursorHtml(x, y));
      await disposeOverlay(moving);
      this.#setPosition(x, y);
    }
    async click(visible, caption) {
      const presenterPage = this.#presenterPage;
      const { options } = presenterPage;
      await this.show();
      await presenterPage.pauseAtStart();
      await this.#pointAt(visible, "click", caption);
      const ripple = await presenterPage.show(
        rippleHtml(presenterPage.nextId("ripple"), this.#x, this.#y, options.ripple ?? options.highlight.caption)
      );
      presenterPage.removeAfter(ripple, 850);
      await presenterPage.wait(200);
      await visible.click();
      await presenterPage.wait(900);
      return "Clicked.";
    }
    async hover(visible, caption) {
      const presenterPage = this.#presenterPage;
      await this.show();
      await presenterPage.pauseAtStart();
      await this.#pointAt(visible, "hover", caption);
      await visible.hover();
      await presenterPage.wait(900);
      return "Hovered.";
    }
    async fill(visible, text, caption) {
      await this.click(visible, caption);
      await visible.fill("");
      await visible.pressSequentially(text, { delay: 100 });
      await this.#presenterPage.wait(900);
      return "Filled.";
    }
    #setPosition(x, y) {
      this.#x = x;
      this.#y = y;
    }
    /**
     * Moves the pointer to the element. With a caption, shows it next to the element and waits until it has been read
     * and faded out, so it isn't left in a stale spot when the action changes the layout.
     */
    async #pointAt(visible, method, caption) {
      const presenterPage = this.#presenterPage;
      await scrollTo(presenterPage, visible, method);
      const box = await visible.boundingBox();
      if (!box) throw new Error(`${method}: ${visible.toString()} has no bounding box`);
      await this.moveTo(box.x + box.width / 2, box.y + box.height / 2);
      await presenterPage.wait(300);
      if (!caption) return;
      const holdMs = holdTime(caption);
      await showCaption(presenterPage, caption, [box], presenterPage.options.highlight, holdMs);
      await presenterPage.wait(holdMs);
    }
  };

  // src/find-page-heading.ts
  async function findPageHeading(page) {
    const headings = page.locator('h1, h2, h3, h4, h5, h6, [role="heading"]');
    const index = await headings.evaluateAll((elements) => {
      const covered = (el, rect) => {
        const x = rect.x + rect.width / 2;
        const y = rect.y + rect.height / 2;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
        const hit = document.elementFromPoint(x, y);
        return !!hit && !el.contains(hit);
      };
      const visible = elements.map((el, index2) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const level = Number(el.getAttribute("aria-level") ?? el.tagName.slice(1)) || 2;
        return { el, index: index2, level, rect: range.getBoundingClientRect(), text: el.textContent?.trim() };
      }).filter(({ el, rect, text }) => text && rect.width > 0 && rect.height > 0 && !covered(el, rect)).sort((a, b) => a.level - b.level || a.rect.top - b.rect.top);
      return visible[0]?.index ?? -1;
    });
    return index < 0 ? null : headings.nth(index);
  }

  // src/highlight.ts
  var DRAG_GAP = 8;
  function areaOf(boxes, gap = DRAG_GAP) {
    if (!boxes.length) throw new Error("areaOf: no boxes");
    const left = Math.min(...boxes.map((b) => b.x)) - gap;
    const top = Math.min(...boxes.map((b) => b.y)) - gap;
    const right = Math.max(...boxes.map((b) => b.x + b.width)) + gap;
    const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + gap;
    return { x: left, y: top, width: right - left, height: bottom - top };
  }
  function dragDuration(area) {
    return Math.round(Math.min(1800, Math.max(700, 500 + Math.hypot(area.width, area.height))));
  }
  function dragState(t, { area, scroll0, maxScroll, height, inset }) {
    const eased = 1 - (1 - t) ** 3;
    const yInPage = scroll0 + area.y + area.height * eased;
    const scroll = Math.min(maxScroll, Math.max(scroll0, yInPage - height + END_GAP));
    const y = yInPage - scroll;
    const top = Math.max(area.y - (scroll - scroll0), inset);
    return { x: area.x + area.width * eased, y, top, scroll };
  }
  function dragHtml(id, area, steps, ms, fadeDelay, fadeMs, palette) {
    const last = steps.at(-1);
    if (!last) throw new Error("dragHtml needs at least one animation step");
    const end = last[1];
    const frames = (css) => steps.map(([t, st]) => `${(t * 100).toFixed(2)}% { ${css(st)} }`).join(" ");
    return `<style>@keyframes ${id}-rect { ${frames((st) => `top:${st.top}px; width:${st.x - area.x}px; height:${Math.max(0, st.y - st.top)}px;`)} }@keyframes ${id}-hand { ${frames((st) => `transform:translate(${st.x - end.x}px, ${st.y - end.y}px);`)} }@keyframes ${id}-out { to { opacity: 0; } }</style><div style="position:absolute; left:${area.x}px; background:${palette.fill}; border-radius:4px; animation:${id}-rect ${ms}ms linear both, ${id}-out ${fadeMs}ms ${fadeDelay}ms both"></div>` + cursorHtml(end.x, end.y, `animation:${id}-hand ${ms}ms linear both;`);
  }
  async function elementArea(element, area) {
    return await element.evaluate((el, area2) => {
      const toBox = (r) => r.width > 0 && r.height > 0 ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
      const elementBox = toBox(el.getBoundingClientRect());
      const transparent = (color) => color === "transparent" || /^rgba\(.*,\s*0\)$/.test(color);
      const behind = () => {
        for (let a = el.parentElement; a; a = a.parentElement) {
          const bg = getComputedStyle(a).backgroundColor;
          if (!transparent(bg)) return bg;
        }
        return "rgb(255, 255, 255)";
      };
      const drawsBox = () => {
        const style = getComputedStyle(el);
        const drawn = /^(input|textarea|select|button|img|svg|video|canvas|iframe)$/i.test(el.tagName);
        const background = style.backgroundImage !== "none" || !transparent(style.backgroundColor) && style.backgroundColor !== behind();
        const border = ["Left", "Right"].some(
          (side) => parseFloat(style[`border${side}Width`]) > 0 && !["none", "hidden"].includes(style[`border${side}Style`]) && !transparent(style[`border${side}Color`])
        );
        const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
        return drawn || background || border || outline || style.boxShadow !== "none";
      };
      if (area2 === "auto" && drawsBox()) return elementBox;
      const range = document.createRange();
      range.selectNodeContents(el);
      return toBox(range.getBoundingClientRect()) ?? elementBox;
    }, area);
  }
  async function boxesOf(visible, area) {
    const elements = await visible.all();
    const whole = area === "box" || area === "auto" && elements.length > 1;
    const boxes = [];
    for (const el of elements) {
      const elBox = whole ? await el.boundingBox() : await elementArea(el, area === "text" ? "text" : "auto").catch(() => el.boundingBox());
      if (elBox) boxes.push(elBox);
    }
    return boxes;
  }
  async function dragSelect(presenterPage, area, fadeOutAfter, colors, positionFixed) {
    const { cursor, options, page } = presenterPage;
    await cursor.moveTo(area.x, area.y);
    await presenterPage.wait(150);
    const { height } = await presenterPage.viewport();
    const inset = await presenterPage.topInset();
    const { scroll0, maxScroll } = await page.evaluate((positionFixed2) => {
      const scroll02 = window.scrollY;
      return { scroll0: scroll02, maxScroll: positionFixed2 ? scroll02 : document.documentElement.scrollHeight - innerHeight };
    }, positionFixed);
    const ms = dragDuration(area);
    const context = { area, scroll0, maxScroll, height, inset };
    const steps = Array.from({ length: 61 }, (_, i) => [i / 60, dragState(i / 60, context)]);
    const end = dragState(1, context);
    const fadeDelay = ms + Math.max(0, fadeOutAfter - options.fadeMs);
    const drag = presenterPage.show(
      dragHtml(presenterPage.nextId("drag"), area, steps, ms, fadeDelay, options.fadeMs, colors)
    );
    const scrolling = end.scroll > scroll0 ? scrollAlong(presenterPage, { scroll0, maxScroll, ms, area, height }) : presenterPage.wait(ms);
    const overlay = await drag;
    await cursor.hide();
    await scrolling;
    await cursor.drawAt(end.x, end.y);
    presenterPage.removeAfter(overlay, fadeDelay - ms + options.fadeMs + 50);
    return { x: area.x, y: end.top, width: area.width, height: end.y - end.top };
  }
  async function selectBoxes(presenterPage, boxes, caption, colors, positionFixed) {
    const area = await scrollToArea(presenterPage, areaOf(boxes), caption ? CAPTION_ROOM : 0, positionFixed);
    const holdMs = holdTime(caption);
    const selected = await dragSelect(presenterPage, area, holdMs, colors, positionFixed);
    if (caption) await showCaption(presenterPage, caption, [selected], colors, holdMs);
    return holdMs;
  }
  async function highlight(presenterPage, locator, visible, caption, { style = "normal", area = "auto" } = {}) {
    await presenterPage.cursor.show();
    await presenterPage.pauseAtStart();
    const boxes = await boxesOf(visible, area);
    if (!boxes.length) throw new Error(`highlight: no visible element matches ${locator.toString()}`);
    const { options } = presenterPage;
    const colors = style === "error" ? options.error : options.highlight;
    const holdMs = await selectBoxes(presenterPage, boxes, caption, colors, await isPositionFixed(visible));
    await presenterPage.wait(holdMs + 500);
    return `Highlighted ${boxes.length} element(s).`;
  }

  // src/presenter-page.ts
  var PresenterPage = class {
    page;
    options;
    cursor = new Cursor(this);
    disposed = false;
    #started = false;
    #counter = 0;
    #pending = /* @__PURE__ */ new Map();
    /** The pointer being shown on a page that just opened: a helper waits for it, so it isn't shown twice. */
    #firstPointer;
    constructor(page, options) {
      this.page = page;
      this.options = options;
    }
    get enabled() {
      return this.options.enabled === "auto" ? this.page.video() !== null : this.options.enabled;
    }
    /** Shows the pointer, if enabled: on a page opened from another one, `from` is where it was there. */
    showFirstPointer(from) {
      if (!this.enabled) return;
      this.#firstPointer = from.then((at) => this.cursor.show(at)).catch(() => {
      });
    }
    /** Changes the options. The pointer of a disabled presenter is removed; it comes back on the next helper call. */
    setOptions(options) {
      const wasEnabled = this.enabled;
      this.options = options;
      if (wasEnabled && !this.enabled) void this.cursor.hide();
    }
    /** Drag-selects the text of the page's main heading, then shows the caption. */
    async highlightPageHeading(caption) {
      await this.#firstPointer;
      if (!this.enabled) return "Skipped: the presenter is disabled.";
      await this.cursor.show();
      await this.pauseAtStart();
      const heading = await findPageHeading(this.page);
      if (heading) return await highlight(this, heading, heading, caption, { area: "text" });
      await this.wait(1500);
      return "No heading found.";
    }
    async highlight(locator, caption, options) {
      await this.#firstPointer;
      const visible = await this.#visibleMatches("highlight", locator);
      if (!this.enabled) return `Highlighted ${await visible.count()} element(s).`;
      return await highlight(this, locator, visible, caption, options);
    }
    async click(locator, caption) {
      await this.#firstPointer;
      const visible = await this.#exactlyOne("click", locator);
      if (this.enabled) return await this.cursor.click(visible, caption);
      await visible.click();
      return "Clicked.";
    }
    async hover(locator, caption) {
      await this.#firstPointer;
      const visible = await this.#exactlyOne("hover", locator);
      if (this.enabled) return await this.cursor.hover(visible, caption);
      await visible.hover();
      return "Hovered.";
    }
    async fill(locator, text, caption) {
      await this.#firstPointer;
      const visible = await this.#exactlyOne("fill", locator);
      if (this.enabled) return await this.cursor.fill(visible, text, caption);
      await visible.fill(text);
      return "Filled.";
    }
    /**
     * A short pause before the presenter's first move on the page, so viewers take in the page before the pointer starts
     * moving. Without it, the first helper call moves the pointer as soon as the page shows up, which is hard to follow.
     * Later calls return right away.
     *
     * It lives in the presenter rather than as a wait in the scenario because:
     * - It runs once per page, so a tab opened mid-scenario (e.g. by a link) gets its pause too, with no extra wait for
     *   the scenario author to remember.
     * - Helpers skip it with the rest of the visuals when the presenter is disabled (e.g. a test run without a video),
     *   while a `page.waitForTimeout()` in the scenario would slow every run.
     *
     * It's short (`startPauseMs`, 500 ms by default): the time between starting the recording and the first helper call
     * already shows the still page.
     */
    async pauseAtStart() {
      if (this.#started) return;
      this.#started = true;
      await this.wait(this.options.startPauseMs);
    }
    /** An id for keyframe and class names, unique on the page while a single presenter draws on it. */
    nextId(kind) {
      return `pw-presenter-${kind}-${++this.#counter}`;
    }
    /** Shows an overlay until it's disposed. */
    show(html) {
      return this.page.screencast.showOverlay(html);
    }
    /** Removes the overlay after `ms`; `dispose()` removes it right away. */
    removeAfter(overlay, ms) {
      const timer = setTimeout(() => {
        this.#pending.delete(timer);
        void disposeOverlay(overlay);
      }, ms);
      this.#pending.set(timer, overlay);
    }
    wait(ms) {
      return this.page.waitForTimeout(ms);
    }
    viewport() {
      return this.page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    }
    /**
     * Height of fixed or sticky headers at the top of the page, which hide content scrolled under them. Goes from the
     * topmost element down and stops at a fixed or sticky one at least half the screen tall: that's an overlay layer
     * (e.g. a modal's backdrop), not a header, and whatever is under it is covered.
     */
    topInset() {
      return this.page.evaluate(() => {
        let bottom = 0;
        for (const el of document.elementsFromPoint(innerWidth / 2, 1)) {
          const { position } = getComputedStyle(el);
          if (position !== "fixed" && position !== "sticky") continue;
          const rect = el.getBoundingClientRect();
          if (rect.height >= innerHeight / 2) break;
          bottom = Math.max(bottom, rect.bottom);
        }
        return bottom;
      });
    }
    /** Removes the pointer and any pending overlays. */
    async dispose() {
      this.disposed = true;
      const overlays = [...this.#pending.values()];
      for (const timer of this.#pending.keys()) clearTimeout(timer);
      this.#pending.clear();
      await Promise.all([this.cursor.hide(), ...overlays.map(disposeOverlay)]);
    }
    /**
     * Playwright's actions auto-wait for their element, but `locator.all()` and `locator.count()` return what is there
     * right away. On content that is still loading (e.g. a list after `goto`, a menu after a click) they would find
     * nothing and fail at once, so the helpers first wait for a visible match like Playwright's actions do. Only
     * visible matches count, so a hidden responsive duplicate matched first doesn't cost a timeout.
     */
    async #visibleMatches(method, locator) {
      const { timeout } = this.options;
      const visible = locator.filter({ visible: true });
      try {
        await visible.first().waitFor({ state: "visible", timeout });
      } catch (error) {
        if (this.page.isClosed()) throw error;
        const hidden = await locator.count().catch(() => 0);
        throw new Error(
          `${method}: no visible element matches ${locator.toString()} after ${timeout / 1e3}s` + (hidden ? ` (${plural(hidden, "hidden match")})` : ""),
          { cause: error }
        );
      }
      return visible;
    }
    async #exactlyOne(method, locator) {
      const visible = await this.#visibleMatches(method, locator);
      const count = await visible.count();
      if (count !== 1)
        throw new Error(
          `${method}: the locator must match exactly 1 visible element, it matches ${count} (${locator.toString()})`
        );
      return visible;
    }
  };

  // src/index.ts
  var Presenter = class {
    #context;
    #options;
    /**
     * The open pages, the active one last. Playwright has no notion of an active tab: every page reports itself visible
     * and focused, and `bringToFront` changes nothing observable. So the active tab is emulated as the one opened last
     * or the one the last helper acted on, whichever came later; closing it makes the previous one active again.
     */
    #pages = /* @__PURE__ */ new Map();
    #onPage = (page) => void this.#addPage(page);
    constructor(context, options = {}) {
      this.#context = context;
      this.#options = resolveOptions(DEFAULTS, options);
      context.on("page", this.#onPage);
      for (const page of context.pages()) this.#addPage(page);
    }
    /** The current options with defaults applied, e.g. `timeout` to pass to `page.setDefaultTimeout()`. */
    get options() {
      return this.#options;
    }
    /**
     * Drag-selects the page's main heading, then shows the caption that tells viewers which page they are on. Without
     * `page`, it's the active page: the one opened last or the one the last helper acted on, whichever came later.
     */
    async highlightPageHeading(caption, page = [...this.#pages.keys()].at(-1)) {
      if (!page) throw new Error("highlightPageHeading: the browser context has no open page");
      return await this.#pageOf(page).highlightPageHeading(caption);
    }
    /** Drags one selection over the area of all visible matches (scrolling along), then shows the caption. */
    async highlight(locator, caption, options) {
      return await this.#pageOf(locator.page()).highlight(locator, caption, options);
    }
    /**
     * Clicks with the hand pointer moving there first, and a ripple. With a caption, the pointer rests on the element
     * while the caption is read, then clicks. Needs exactly 1 visible match.
     */
    async click(locator, caption) {
      return await this.#pageOf(locator.page()).click(locator, caption);
    }
    /** Hovers with the hand pointer moving there first, showing the caption, if any. Needs exactly 1 visible match. */
    async hover(locator, caption) {
      return await this.#pageOf(locator.page()).hover(locator, caption);
    }
    /**
     * Clicks (showing the caption, if any), clears, then types the text key by key, so viewers watch it being typed.
     * Disabled, it's a plain instant `fill()`. Needs exactly 1 visible match.
     */
    async fill(locator, text, caption) {
      return await this.#pageOf(locator.page()).fill(locator, text, caption);
    }
    /**
     * Changes options after creation. When using playwright-cli, it's the only way to set them: `run-code --filename`
     * can't pass arguments to the bundle.
     */
    configure(options) {
      this.#options = resolveOptions(this.#options, options);
      for (const presenterPage of this.#pages.values()) presenterPage.setOptions(this.#options);
    }
    /** Removes the pointers and any pending overlays, and stops following new pages. */
    async dispose() {
      this.#context.off("page", this.#onPage);
      await Promise.all([...this.#pages.values()].map((presenterPage) => presenterPage.dispose()));
    }
    #addPage(page) {
      const presenterPage = new PresenterPage(page, this.#options);
      this.#pages.set(page, presenterPage);
      page.once("close", () => {
        this.#pages.delete(page);
        void presenterPage.dispose();
      });
      presenterPage.showFirstPointer(this.#pointerOnOpener(page));
      return presenterPage;
    }
    /** The pointer of a page opened from another one continues from where it was there, e.g. on the clicked link. */
    async #pointerOnOpener(page) {
      const opener = await page.opener();
      return opener ? this.#pages.get(opener)?.cursor.position : void 0;
    }
    /** Returns the page's presenter page and makes the page the active one. */
    #pageOf(page) {
      const presenterPage = this.#pages.get(page);
      if (!presenterPage) return this.#addPage(page);
      this.#pages.delete(page);
      this.#pages.set(page, presenterPage);
      return presenterPage;
    }
  };
  return __toCommonJS(index_exports);
})();
await page.presenter?.dispose().catch(() => {});
const context = page.context();
const presenter = new __presenter.Presenter(context, { enabled: true });
const attach = (p) => { p.presenter = presenter; };
for (const p of context.pages()) attach(p);
context.on('page', attach);
const dispose = presenter.dispose.bind(presenter);
presenter.dispose = async () => { context.off('page', attach); await dispose(); };
return "Installed page.presenter: highlightPageHeading(caption, page), highlight(locator, caption, { style, area }), click(locator, caption), hover(locator, caption), fill(locator, text, caption), configure(options).";
}
