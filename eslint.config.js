// Minimal, pragmatic lint floor (architecture review §5): @eslint/js
// recommended, correct globals per environment. Style rules are deliberately
// out of scope — this exists to catch real errors (undefined globals, unused
// vars, unsafe patterns), not to argue about formatting.
import js from "@eslint/js";
import globals from "globals";

export default [
    {
        ignores: [
            "last_deploy/",
            "node_modules/",
            "md/",
            ".claude/",
            "archive/",
            "docs/",
            // static/ is assets, except the service-worker template (real JS,
            // also loaded by test/sw.test.mjs via new Function — must parse).
            "static/**",
            "!static/sw.js",
            // Materialized locally from src/aliases.stub.js by the pretest
            // hook; gitignored and may hold personal data — don't lint it.
            "src/aliases.js",
            // Third-party build, copied verbatim; and the gitignored parts of wrapped/.
            "wrapped/**/*.min.js",
            "wrapped/**/private/",
            "wrapped/**/output/",
            "wrapped/figma/",
            "wrapped/wrapped.py",
        ],
    },
    js.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: "module",
        },
    },
    {
        // Browser code (bundled by esbuild).
        files: ["src/**/*.js"],
        languageOptions: {
            globals: {
                ...globals.browser,
                // Build-time constant injected by esbuild --define (see
                // build.sh / catalog.js); a typeof guard covers plain Node.
                __WORKS_VERSION__: "readonly",
            },
        },
    },
    {
        // Playwright spec + config: Node context, but page.evaluate callbacks
        // execute in the browser, so both global sets apply.
        files: ["e2e/**/*.js", "playwright.config.js"],
        languageOptions: {
            globals: { ...globals.node, ...globals.browser },
        },
    },
    {
        // Service-worker template.
        files: ["static/sw.js"],
        languageOptions: {
            sourceType: "script",
            globals: { ...globals.serviceworker },
        },
    },
    {
        // The wrapped deck: classic scripts, so its page opens from file://.
        // Each file declares one global, which the ones after it read.
        files: ["wrapped/**/*.js"],
        languageOptions: { sourceType: "script", globals: globals.browser },
        rules: { "no-unused-vars": ["error", { vars: "local" }] },
    },
    { files: ["wrapped/**/slides.js"], languageOptions: { globals: { Engine: "readonly", Sound: "readonly" } } },
    { files: ["wrapped/**/quotes/*.js", "wrapped/engine/export.js"], languageOptions: { globals: { Sound: "readonly" } } },
    {
        files: ["wrapped/engine/player.js"],
        languageOptions: { globals: { Engine: "readonly", Slides: "readonly", Sound: "readonly", Names: "readonly", Exporter: "readonly" } },
    },
    {
        // The wrapped tools: Node, but their page.evaluate callbacks run in the deck.
        files: ["wrapped/**/*.mjs"],
        languageOptions: {
            globals: { ...globals.node, ...globals.browser, Slides: "readonly", Sound: "readonly" },
        },
        rules: { "no-unused-vars": ["error", { ignoreRestSiblings: true }] },
    },
    {
        // Node: build/dev scripts, tests, and this config file.
        files: ["scripts/**/*.mjs", "test/**/*.mjs", "eslint.config.js"],
        languageOptions: {
            globals: { ...globals.node },
        },
    },
];
