// The one tooltip implementation. Replaces the four per-component copies,
// which had drifted: only the calendar's clamped to the viewport correctly
// (client-coords math, then converted to page coords), and tap-dismissal
// lived in TabComponent's constructor behind a hardcoded allowlist of OTHER
// components' CSS class names — an inversion this module replaces with
// explicit ownership registration (own()/attach()).
//
// All tooltips render into the single body-level #tooltip div (they never
// coexist), which also keeps them visible inside the fullscreen overlays:
// requestFullscreen() is called on <html>, so a <body> child stays renderable.
import * as d3 from "d3";

// Placement for a tooltip of (width × height) triggered at client coords
// (x, y) in a (vw × vh) viewport: prefer below-right of the pointer, flip
// above/left of it when that would overflow, and finally hard-clamp fully
// on-screen. Pure — exported for tests.
export function clampToViewport({ x, y, width, height, vw, vh, margin = 10 }) {
    let left = x + margin;
    let top = y + margin;
    if (left + width > vw) left = x - width - margin;
    if (top + height > vh) top = y - height - margin;
    left = Math.max(margin, Math.min(left, vw - width - margin));
    top = Math.max(margin, Math.min(top, vh - height - margin));
    return { left, top };
}

// True when `node` or any ancestor is in `owned`. Walks parentNode so a
// registered trigger's child (the span inside a stat tile, a tspan in an
// axis label) counts as the trigger. Pure — exported for tests.
export function isOwnedNode(node, owned) {
    for (let n = node; n; n = n.parentNode) {
        if (owned.has(n)) return true;
    }
    return false;
}

class Tooltip {
    constructor() {
        this._owned = new WeakSet();
        this._listenersInstalled = false;
        this._anchor = null;
        this._scale = null;
        this._touchedAt = -Infinity;
        this._shownByTap = false;
    }

    // Lazy: never touches the DOM at import time (modules load under Node
    // for tests) and tolerates pages without a #tooltip div by creating one.
    _div() {
        let div = d3.select('#tooltip');
        if (div.empty()) {
            div = d3.select('body').append('div')
                .attr('class', 'tooltip')
                .attr('id', 'tooltip')
                .style('display', 'none');
        }
        return div;
    }

    // One document-level listener dismisses on any tap/click that is not
    // inside the tooltip and not on a registered trigger (triggers' own
    // handlers re-show or replace the content). This is what makes every
    // tooltip — including the calendar's, which previously had no
    // tap-outside path at all — dismissible on touch.
    _installListeners() {
        if (this._listenersInstalled) return;
        this._listenersInstalled = true;
        document.addEventListener('click', (e) => {
            const node = this._div().node();
            if (!node || node.style.display === 'none') return;
            if (node.contains(e.target)) return;
            if (isOwnedNode(e.target, this._owned)) return;
            this.hide();
        });
        document.addEventListener('pointerdown', (e) => {
            this._touchedAt = e.pointerType === 'touch' ? e.timeStamp : -Infinity;
        }, true);
        // Only a zoom: the view also resizes when a phone's toolbar hides on
        // scroll, and re-fitting then would drag a tooltip whose trigger has
        // scrolled away back onto the screen.
        const vv = window.visualViewport;
        vv?.addEventListener('resize', () => {
            if (vv.scale === this._scale) return;
            if (this._div().node()?.style.display === 'block') this._place();
        });
    }

    // Register elements as tooltip triggers for dismissal purposes only —
    // for callers that manage their own show/hide handlers (gated mouseover
    // logic, click-toggles). Accepts a d3 selection or a single node.
    own(selectionOrNode) {
        this._installListeners();
        if (selectionOrNode instanceof Element) {
            this._owned.add(selectionOrNode);
            return;
        }
        const owned = this._owned;
        selectionOrNode.each(function () { owned.add(this); });
    }

    // `html` is the tooltip BODY — the close button is prepended here, once,
    // instead of by every caller. maxWidth: stat tooltips cap at 320px; the
    // wide ones (day/work tables) pass null and take the CSS default.
    show(event, html, { maxWidth = null } = {}) {
        this._installListeners();
        this._shownByTap = performance.now() - this._touchedAt < 1000;
        this._anchor = { x: event.pageX, y: event.pageY };
        const div = this._div()
            .html(`<span class="tooltip-close">&times;</span>${html}`)
            .style('display', 'block')
            .style('--tooltip-max-width', maxWidth);
        div.select('.tooltip-close').on('click', () => this.hide());
        this._place();
    }

    // Fits the open tooltip to the current zoom. Runs again whenever the zoom
    // changes, since a tooltip fitted to the old zoom shrinks or grows with
    // the page: opened zoomed in and then zoomed out, it was too small to read.
    _place() {
        // The visible part of the page, which a pinch-zoom shrinks and moves.
        // innerWidth, 100vw and clientX all describe the unzoomed page, so
        // fitting to them put a zoomed-in phone's tooltip off-screen.
        const vv = window.visualViewport;
        const view = vv
            ? { left: vv.pageLeft, top: vv.pageTop, width: vv.width, height: vv.height }
            : { left: window.scrollX, top: window.scrollY, width: window.innerWidth, height: window.innerHeight };
        // Lay the tooltip out at its unzoomed size and shrink it by the zoom,
        // so it reads the same at any zoom. Fitting it to the zoomed view's
        // few CSS pixels instead wrapped it into an unreadable column. Zoom
        // is measured from fully zoomed out, not from scale 1: the viewport
        // meta's initial-scale is below 1.
        const zoom = Math.max(1, document.documentElement.clientWidth / view.width);
        this._scale = vv?.scale ?? null;
        const screen = { width: view.width * zoom, height: view.height * zoom };
        const div = this._div()
            .style('--view-width', screen.width + 'px')
            .style('--view-height', screen.height + 'px')
            .style('transform', zoom > 1 ? `scale(${1 / zoom})` : null);

        const node = div.node();
        const { left, top } = clampToViewport({
            x: (this._anchor.x - view.left) * zoom, y: (this._anchor.y - view.top) * zoom,
            width: node.offsetWidth, height: node.offsetHeight,
            vw: screen.width, vh: screen.height,
        });
        div.style('left', (view.left + left / zoom) + 'px')
            .style('top', (view.top + top / zoom) + 'px');
    }

    hide() {
        this._div().style('display', 'none');
        this._shownByTap = false;
    }

    // Convenience for the common trigger shape: show on hover and on
    // tap/click, hide on mouseleave. Registers the selection via own().
    attach(selection, getHtml, { maxWidth = null, hideOnLeave = true, click = true } = {}) {
        this.own(selection);
        const show = (event, d) => {
            const html = getHtml(event, d);
            if (html == null) return; // trigger declined (e.g. empty calendar day)
            this.show(event, html, { maxWidth });
        };
        // After a tap, a browser that also has a mouse cursor (a touchscreen
        // laptop) moves hover back to that cursor. That counts as leaving the
        // tapped trigger, and as entering whatever trigger the cursor is over.
        // A tapped tooltip waits for a tap or click, which a second trigger's
        // own click handler still answers.
        selection.style('cursor', 'pointer').on('mouseenter.tooltip', (event, d) => {
            if (this._shownByTap) return;
            show(event, d);
        });
        if (hideOnLeave) selection.on('mouseleave.tooltip', (event) => {
            // On a small or zoomed screen the tooltip can only fit over the
            // trigger, and appearing under the pointer counts as leaving.
            if (this._div().node().contains(event.relatedTarget)) return;
            if (this._shownByTap) return;
            this.hide();
        });
        if (click) selection.on('click.tooltip', show);
    }
}

// The app-wide instance; every component imports this.
export const tooltip = new Tooltip();
