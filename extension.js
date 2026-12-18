const Cinnamon = imports.gi.Cinnamon;
const GLib = imports.gi.GLib;
const Meta = imports.gi.Meta;
const ByteArray = imports.byteArray;
const GnomeSession = imports.misc.gnomeSession;

const STATE_DIR = GLib.build_filenamev([GLib.get_user_state_dir(), "cinnamon-window-session"]);
const STATE_FILE = GLib.build_filenamev([STATE_DIR, "windows.json"]);
const SESSION = GLib.getenv("XDG_SESSION_ID");
const BOOT = ByteArray.toString(GLib.file_get_contents("/proc/sys/kernel/random/boot_id")[1]).trim();
const tracker = Cinnamon.WindowTracker.get_default();
const apps = Cinnamon.AppSystem.get_default();

let timer = 0;
let previous = "";
let restoring = null;
let started = 0;
let launched = false;
let frozen = false;
let sessionProxy = null;
let sessionSignal = 0;

function windows() {
    return Meta.get_window_actors(global.display).map(actor => actor.meta_window)
        .filter(window => window.get_window_type() === Meta.WindowType.NORMAL && !window.is_skip_taskbar())
        .map(window => {
            const app = tracker.get_window_app(window);
            const id = app && app.get_id();
            const workspace = window.get_workspace();
            return id && workspace && apps.lookup_app(id)
                ? { window, app: id, title: window.get_title() || "",
                    workspace: workspace.index(), sticky: window.is_on_all_workspaces() }
                : null;
        }).filter(Boolean);
}

function save() {
    const state = {
        session: SESSION,
        boot: BOOT,
        workspaces: global.workspace_manager.get_n_workspaces(),
        active: global.workspace_manager.get_active_workspace_index(),
        windows: windows().map(({ app, title, workspace, sticky }) =>
            ({ app, title, workspace, sticky }))
            .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    };
    const data = JSON.stringify(state);
    if (data === previous)
        return;
    try {
        GLib.mkdir_with_parents(STATE_DIR, 0o700);
        GLib.file_set_contents(STATE_FILE, data);
        previous = data;
    } catch (e) {
        global.logError(`session-restore: no se pudo guardar la sesión: ${e}`);
    }
}

function restore() {
    const current = windows();
    // Prefer exact titles when an app restores multiple different windows.
    for (const exact of [true, false]) {
        if (!exact && GLib.get_monotonic_time() - started < 5 * 1000000)
            break;
        for (const item of current) {
            if (item.window._sessionRestoreMatched)
                continue;
            const saved = restoring.windows.find(entry => !entry.used && entry.app === item.app &&
                (!exact || entry.title === item.title));
            if (!saved)
                continue;
            saved.used = true;
            item.window._sessionRestoreMatched = true;
            const workspace = global.workspace_manager.get_workspace_by_index(saved.workspace);
            if (!saved.sticky && item.window.is_on_all_workspaces())
                item.window.unstick();
            if (workspace && !saved.sticky)
                item.window.change_workspace(workspace);
            if (saved.sticky && !item.window.is_on_all_workspaces())
                item.window.stick();
        }
    }

    const elapsed = (GLib.get_monotonic_time() - started) / 1000000;
    if (!launched && elapsed >= 18) {
        launched = true;
        const counts = new Map();
        for (const entry of restoring.windows)
            counts.set(entry.app, (counts.get(entry.app) || 0) + 1);
        for (const [id, count] of counts) {
            const app = apps.lookup_app(id);
            if (!app)
                continue;
            const missing = count - current.filter(item => item.app === id).length;
            for (let i = 0; i < missing; i++) {
                try {
                    app.open_new_window(-1);
                } catch (e) {
                    global.logError(`session-restore: no se pudo abrir ${id}: ${e}`);
                    break;
                }
            }
        }
    }
    if (elapsed >= 60) {
        restoring = null;
        save();
    }
}

function init() {}

function enable() {
    frozen = false;
    GnomeSession.SessionManager((proxy, error) => {
        if (error || !timer)
            return;
        sessionProxy = proxy;
        sessionSignal = proxy.connectSignal("SessionOver", () => {
            if (!restoring)
                save();
            frozen = true;
        });
    });
    try {
        const [ok, bytes] = GLib.file_get_contents(STATE_FILE);
        if (ok) {
            const state = JSON.parse(ByteArray.toString(bytes));
            // Self-check: never relaunch arbitrary commands from a corrupt or old state file.
            if ((state.session !== SESSION || state.boot !== BOOT) && Array.isArray(state.windows) &&
                state.windows.every(entry => typeof entry.app === "string" &&
                    Number.isInteger(entry.workspace) && entry.workspace >= 0 &&
                    typeof entry.title === "string")) {
                restoring = state;
                const n = Math.min(32, Math.max(1, state.workspaces || 1));
                while (global.workspace_manager.get_n_workspaces() < n)
                    global.workspace_manager.append_new_workspace(false, global.get_current_time());
                if (Number.isInteger(state.active) && state.active >= 0 && state.active < n)
                    global.workspace_manager.get_workspace_by_index(state.active)
                        .activate(global.get_current_time());
                started = GLib.get_monotonic_time();
                launched = false;
            }
        }
    } catch (e) {
        if (!e.matches || !e.matches(GLib.FileError, GLib.FileError.NOENT))
            global.logError(`session-restore: estado no legible: ${e}`);
    }
    timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
        if (frozen)
            return GLib.SOURCE_CONTINUE;
        if (restoring)
            restore();
        else
            save();
        return GLib.SOURCE_CONTINUE;
    });
}

function disable() {
    if (sessionProxy && sessionSignal)
        sessionProxy.disconnectSignal(sessionSignal);
    sessionProxy = null;
    sessionSignal = 0;
    if (timer) {
        GLib.source_remove(timer);
        timer = 0;
    }
    if (!restoring && !frozen)
        save();
    restoring = null;
}
