"use client";

import { useEffect } from "react";

/** Keep the active field above the keyboard in the browser and installed app. */
export function useFormKeyboard() {
  useEffect(() => {
    const viewport = window.visualViewport;
    const keyboard = (navigator as Navigator & {virtualKeyboard?: EventTarget & {boundingRect: DOMRect}}).virtualKeyboard;
    const root = document.documentElement.style;
    let frame = 0, timer = 0;
    let editor: HTMLTextAreaElement | null = null;

    function reset() {
      root.removeProperty("--keyboard-cover");
      editor?.style.removeProperty("--editor-height");
      editor = null;
    }
    function measure() {
      frame = 0;
      // Blur happens between pressing and releasing a button. Keep it in
      // place until the click lands, especially when two lines wrap.
      if (document.querySelector(".fields button:active")) return;
      const input = document.activeElement;
      if (!(input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) ||
          input.readOnly || input.type === "date" || !input.closest(".fields,.roster-filter")) return reset();
      if (editor && editor !== input) reset();

      // The browser or the OS may report the smaller viewport first.
      // Use the smallest available area once, without adding overlapping insets.
      const top = Math.max(0, viewport?.offsetTop || 0);
      const height = window.innerHeight;
      const bottom = Math.min(height, top + (viewport?.height || height), keyboard?.boundingRect.top || height);
      if (bottom <= top) return;
      const style = getComputedStyle(input);
      const start = top + (parseFloat(style.scrollMarginTop) || 12);
      const end = bottom - (parseFloat(style.scrollMarginBottom) || 14);
      const space = end - start;
      // Leave room to scroll past the last field, even on a short form.
      root.setProperty("--keyboard-cover", Math.ceil(height - bottom) + "px");
      const next = input.closest(".fields > *")?.nextElementSibling;
      const action = next?.matches('[type="submit"],.error-line') ? next : null;
      if (input instanceof HTMLTextAreaElement) {
        editor = input;
        const reserve = action ? action.getBoundingClientRect().bottom - input.getBoundingClientRect().bottom : 0;
        input.style.setProperty("--editor-height", Math.max(76, Math.floor(space - reserve)) + "px");
      }

      let rect = (input.closest(".input-box") || input).getBoundingClientRect();
      const label = input.closest(".field")?.getBoundingClientRect();
      if (label && label.height <= space) rect = label;
      // Include the save button when it fits, without sacrificing the text.
      const below = action?.getBoundingClientRect();
      const last = below && below.bottom - rect.top <= space ? below.bottom : rect.bottom;
      if (rect.top < start) window.scrollBy(0, Math.round(rect.top - start));
      else if (last > end) window.scrollBy(0, Math.round(Math.min(last - end, rect.top - start)));
    }
    function queue() {
      if (!frame) frame = window.requestAnimationFrame(measure);
    }
    function focus() {
      queue();
      // WebKit can finish its native pan after the last resize event.
      window.clearTimeout(timer);
      timer = window.setTimeout(queue, 360);
    }
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", queue);
    document.addEventListener("input", queue);
    document.addEventListener("pointerup", queue);
    document.addEventListener("pointercancel", queue);
    window.addEventListener("resize", queue);
    viewport?.addEventListener("resize", queue);
    viewport?.addEventListener("scroll", queue);
    keyboard?.addEventListener("geometrychange", queue);
    return () => {
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", queue);
      document.removeEventListener("input", queue);
      document.removeEventListener("pointerup", queue);
      document.removeEventListener("pointercancel", queue);
      window.removeEventListener("resize", queue);
      viewport?.removeEventListener("resize", queue);
      viewport?.removeEventListener("scroll", queue);
      keyboard?.removeEventListener("geometrychange", queue);
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      reset();
    };
  }, []);
}
