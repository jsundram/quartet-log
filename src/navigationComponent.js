import * as d3 from "d3";
import { clearDataUrl } from './urlConfig.js';
import { DateFilterWidget } from './dateFilterWidget.js';
import { getTheme, cycleTheme } from './themeManager.js';

// Breathing room under an open Player dropdown, and the height below which
// fitting it to the viewport stops helping — a landscape phone leaves little
// room under the toolbar, and a 40px sliver is worse to scroll than a short
// list that overhangs it.
const DROPDOWN_VIEWPORT_MARGIN = 8;
const DROPDOWN_MIN_HEIGHT = 180;

const THEME_LABEL = { auto: 'Theme: Auto', light: 'Theme: Light', dark: 'Theme: Dark' };

function updateThemeLabel() {
    const el = document.querySelector('[data-theme-label]');
    if (el) el.textContent = THEME_LABEL[getTheme()];
}

// In-page views participate in hash routing. Each one corresponds to a
// `#<view>` URL fragment so the browser back button works as expected.
const IN_PAGE_VIEWS = new Set(['main', 'calendar', 'dashboard', 'log']);
const VIEW_TO_SELECTOR = {
    main: '#mainContent',
    calendar: '#calendar',
    dashboard: '#dashboard',
    log: '#log',
};

function viewFromHash() {
    const v = (window.location.hash || '').slice(1);
    return IN_PAGE_VIEWS.has(v) ? v : 'main';
}

export class NavigationComponent {
    constructor(onFilterChange, onDownloadCSV, onViewChange = null) {
        this.onFilterChange = onFilterChange;
        this.onDownloadCSV = onDownloadCSV;
        this.onViewChange = onViewChange;
        this.selectedPlayers = new Set();
        this.availablePlayers = [];
        // The Part filter's source of truth. The .part-btn.active class is a
        // REFLECTION of this field, not the state itself.
        this.selectedPart = "ANY";
        this.dateFilter = new DateFilterWidget('#dateSlider', () => this.onFilterChange('date'));

        // Close dropdown when clicking outside
        document.addEventListener('click', (e) => {
            const multiselect = document.getElementById('playerSelect');
            if (multiselect && !multiselect.contains(e.target)) {
                this.closeDropdown();
            }
        });
    }

    createMenu() {
        // Idempotent: d3 .on bindings replace themselves, but the document/
        // window listeners below would stack on a re-init (error → re-enter
        // URL) — wire them exactly once and keep teardown handles.
        const rewireOnly = this._menuWired;

        const hamburgerMenu = d3.select(".hamburger-menu");
        const menuItems = d3.select(".menu-items");
        const menuRoot = document.getElementById("menu");

        hamburgerMenu.on("click", (event) => {
            // Stop the click bubbling to the document-level outside-click
            // handler below, which would otherwise immediately re-close the
            // menu we just opened.
            event.stopPropagation();
            menuItems.style("display",
                menuItems.style("display") === "block" ? "none" : "block"
            );
        });

        // Native dismiss patterns: tap outside, or press Escape. Once-only,
        // with teardown handles kept on the instance.
        if (!rewireOnly) {
            this._onDocClick = (e) => {
                if (menuRoot && !menuRoot.contains(e.target)) {
                    menuItems.style("display", "none");
                }
            };
            this._onDocKeydown = (e) => {
                if (e.key === "Escape") menuItems.style("display", "none");
            };
            document.addEventListener("click", this._onDocClick);
            document.addEventListener("keydown", this._onDocKeydown);
        }

        // Render the theme label once so it reflects whatever the head-
        // script applied from localStorage on this page load.
        updateThemeLabel();

        d3.selectAll(".menu-item").on("click", (event) => {
            event.preventDefault();
            const view = d3.select(event.currentTarget).attr("data-view");

            // Theme: cycle through auto → light → dark → auto, keep the
            // menu open so the user can see the label update. The actual
            // re-render of color-baking components happens via the
            // themeManager subscription wired up in app.js.
            if (view === "theme") {
                cycleTheme();
                updateThemeLabel();
                return;
            }

            // Copy setup link: keep the menu open (like Theme) so the
            // "Copied!" flash on the item is visible. The app fills in the
            // handler; it reads the saved URL and copies a ?data=… link.
            if (view === "copy-config") {
                if (this.onCopyConfig) this.onCopyConfig();
                return;
            }

            menuItems.style("display", "none");

            // Force a shell update: drop the SW caches and reload so the latest
            // deploy reinstalls. The escape hatch for a wedged home-screen app;
            // safe even when already current (just a hard refresh).
            if (view === "update") {
                if (this.onForceUpdate) this.onForceUpdate();
                return;
            }

            if (view === "download-csv") {
                if (this.onDownloadCSV) this.onDownloadCSV();
                return;
            }

            if (view === "logout") {
                if (confirm("This will log you out and clear everything saved on this device: your data URL, the form you log through, and anything you had queued or part-typed. You'll need to set it up again to use the app. Continue?")) {
                    // All of it, not just the URL: the log form holds player
                    // names in its queue, its sitting and its draft, and a
                    // form config left behind would point the next person's
                    // entries at the previous person's spreadsheet.
                    if (this.onLogout) this.onLogout();
                    clearDataUrl();
                    window.location.reload();
                }
                return;
            }

            if (view === "about") {
                window.location.href = "./about.html";
                return;
            }

            // Temporary: opens the band test inside the installed app, where
            // the status bar reads as it does for the app itself.
            if (view === "band-test") {
                window.location.href = "./band-test.html";
                return;
            }

            if (IN_PAGE_VIEWS.has(view)) {
                const targetHash = `#${view}`;
                if (window.location.hash === targetHash) return; // already there
                // Mutate the hash; the hashchange listener below applies the view.
                window.location.hash = targetHash;
            }
        });

        // Hash-routing: react to back/forward and direct URL edits.
        if (!rewireOnly) {
            this._onHashChange = () => this.applyView(viewFromHash());
            window.addEventListener("hashchange", this._onHashChange);
            // An open Player list is sized to a viewport that rotation or a
            // software keyboard can take away underneath it, and it would
            // keep the taller height until closed and reopened.
            this._onResize = () => {
                const dropdown = document.querySelector("#playerSelect .player-dropdown");
                if (dropdown?.classList.contains("open")) this.fitDropdownHeight();
            };
            window.addEventListener("resize", this._onResize);
        }
        this._menuWired = true;
    }

    // Toggle which view container is visible. Pure DOM + notification — does
    // NOT mutate the URL (that's the menu click handler's job, via the hash).
    applyView(view) {
        if (!IN_PAGE_VIEWS.has(view)) view = "main";
        Object.values(VIEW_TO_SELECTOR).forEach(sel => {
            d3.select(sel).style("display", "none");
        });
        d3.select(VIEW_TO_SELECTOR[view]).style("display", "block");
        if (this.onViewChange) this.onViewChange(view);
    }

    // Called once at startup so the initial URL hash (e.g. /index.html#dashboard)
    // is honored. Safe to call after components are initialized.
    applyInitialView() {
        this.applyView(viewFromHash());
    }

    createRadioButtons() {
        const parts = ["V1", "V2", "VA", "ANY"];
        // Idempotent: a re-init rebuilds the group instead of stacking a
        // second row of buttons. The current selection survives via
        // this.selectedPart (state, not DOM, is the source of truth).
        d3.select("#radioButtons .part-buttons").remove();
        // Prepend so Part sits to the left of the existing Player widget.
        const group = d3.select("#radioButtons")
            .insert("div", ":first-child")
            .attr("class", "part-buttons")
            .attr("role", "radiogroup")
            .attr("aria-label", "Part filter");

        parts.forEach(part => {
            group.append("button")
                .attr("type", "button")
                .attr("class", `part-btn${part === this.selectedPart ? " active" : ""}`)
                .attr("data-part", part)
                .text(part)
                .on("click", () => this.handlePartClick(part));
        });
    }

    handlePartClick(part) {
        this.selectedPart = part;
        // Reflect state into the DOM (never read back from it). Scoped to this
        // group: the log form has a part selector of its own, and a
        // document-wide restyle would clear its selection while its own state
        // still said otherwise.
        d3.selectAll("#radioButtons .part-btn").classed("active", function () {
            return d3.select(this).attr("data-part") === part;
        });
        this.onFilterChange("part");
    }

    createDateFilter() {
        this.dateFilter.render();
    }

    getSelectedDates() {
        return this.dateFilter.getRange();
    }

    getSelectedPart() {
        return this.selectedPart;
    }

    getSelectedPlayers() {
        return Array.from(this.selectedPlayers);
    }

    // No selection is dropped here: extractUniquePlayers is passed the
    // current one and lists it whether or not the window ranks it on.
    populatePlayerDropdown(players) {
        this.availablePlayers = players;

        this.renderDropdown();
        this.updateTriggerText();
        this.sizePlayerWidget();
    }

    // Size the trigger + dropdown to the widest player name so that selecting
    // a long name (or opening the dropdown) doesn't cause a layout shift in
    // the surrounding row.
    sizePlayerWidget() {
        if (this.availablePlayers.length === 0) return;

        const trigger = document.querySelector("#playerSelect .player-select-trigger");
        const dropdown = document.querySelector("#playerSelect .player-dropdown");
        if (!trigger || !dropdown) return;

        const ctx = document.createElement("canvas").getContext("2d");
        ctx.font = window.getComputedStyle(trigger).font;

        // Every label the trigger might display
        const candidates = [
            "ANY",
            `${this.availablePlayers.length} selected`,
            ...this.availablePlayers,
        ];
        const maxText = Math.max(...candidates.map(s => ctx.measureText(s).width));

        // Trigger padding is 4px 8px → 16px horizontal.
        trigger.style.minWidth = Math.ceil(maxText + 16) + "px";
        // Dropdown options add a checkbox (~16px) and 6px gap on top of the
        // same 16px horizontal padding.
        dropdown.style.minWidth = Math.ceil(maxText + 16 + 16 + 6) + "px";
    }

    renderDropdown() {
        const dropdown = d3.select("#playerSelect .player-dropdown");
        dropdown.html("");

        // Add "Clear All" option if there are selections
        if (this.selectedPlayers.size > 0) {
            dropdown.append("div")
                .attr("class", "player-clear")
                .text("Clear All")
                .on("click", (e) => {
                    e.stopPropagation();
                    this.clearPlayerSelections();
                });
        }

        // Add player options with checkboxes
        this.availablePlayers.forEach(player => {
            const option = dropdown.append("div")
                .attr("class", "player-option");

            option.append("input")
                .attr("type", "checkbox")
                .attr("id", `player-${player}`)
                .attr("checked", this.selectedPlayers.has(player) ? "checked" : null)
                .on("change", (e) => {
                    e.stopPropagation();
                    this.togglePlayerSelection(player);
                });

            option.append("label")
                .attr("for", `player-${player}`)
                .text(player)
                .on("click", (e) => {
                    e.stopPropagation();
                    // Let the label's default behavior toggle the checkbox
                });
        });

        // Set up trigger click handler
        d3.select("#playerSelect .player-select-trigger")
            .on("click", (e) => {
                e.stopPropagation();
                this.toggleDropdown();
            });
    }

    togglePlayerSelection(player) {
        if (this.selectedPlayers.has(player)) {
            this.selectedPlayers.delete(player);
        } else {
            this.selectedPlayers.add(player);
        }
        this.renderDropdown();
        this.updateTriggerText();
        this.onFilterChange("player");
    }

    clearPlayerSelections() {
        this.selectedPlayers.clear();
        this.renderDropdown();
        this.updateTriggerText();
        this.onFilterChange("player");
    }

    updateTriggerText() {
        const trigger = d3.select("#playerSelect .player-select-trigger");
        const count = this.selectedPlayers.size;
        if (count === 0) {
            trigger.text("ANY");
        } else if (count === 1) {
            trigger.text(Array.from(this.selectedPlayers)[0]);
        } else {
            trigger.text(`${count} selected`);
        }
    }

    // How tall the open list may be: the room between the trigger and the
    // bottom of the window. A CSS constant cannot ask that question — the
    // trigger's distance from the bottom depends on the viewport AND on how
    // far the page is scrolled — and the 300px it used to be showed 11 names
    // on a phone with room for 30. Measured on open rather than on populate,
    // since scrolling moves the trigger between the two.
    fitDropdownHeight() {
        const trigger = document.querySelector("#playerSelect .player-select-trigger");
        const dropdown = document.querySelector("#playerSelect .player-dropdown");
        if (!trigger || !dropdown) return;
        const below = window.innerHeight - trigger.getBoundingClientRect().bottom;
        dropdown.style.maxHeight =
            Math.max(DROPDOWN_MIN_HEIGHT, below - DROPDOWN_VIEWPORT_MARGIN) + "px";
    }

    toggleDropdown() {
        const dropdown = d3.select("#playerSelect .player-dropdown");
        const isOpen = dropdown.classed("open");
        if (!isOpen) this.fitDropdownHeight();
        dropdown.classed("open", !isOpen);
    }

    closeDropdown() {
        d3.select("#playerSelect .player-dropdown").classed("open", false);
    }
}