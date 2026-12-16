#!/usr/bin/env python3
"""EriiPet — Standalone Uesugi Erii (上杉绘梨衣) Desktop Pet for Linux.

Zero binding to any website, software, or AI model. Pure desktop companion
built with Python 3 + GTK 3 + WebKit2GTK 4.1 + gtk-layer-shell / X11 fallback.
"""

from __future__ import annotations

import json
import math
import os
import signal
import socket
import sys
import threading
import time
from pathlib import Path
from typing import Any

# Auto-select XWayland on GNOME Wayland (Mutter lacks zwlr-layer-shell-v1)
if (
    not os.environ.get("GDK_BACKEND")
    and os.environ.get("DISPLAY")
    and "gnome" in os.environ.get("XDG_CURRENT_DESKTOP", "").lower()
):
    os.environ["GDK_BACKEND"] = "x11"

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
try:
    gi.require_version("GtkLayerShell", "0.1")
    from gi.repository import GtkLayerShell
except Exception:
    GtkLayerShell = None

import cairo
from gi.repository import Gdk, GLib, Gtk, WebKit2

AppIndicator = None
for _ns in ("AyatanaAppIndicator3", "AppIndicator3"):
    try:
        gi.require_version(_ns, "0.1")
        AppIndicator = getattr(__import__(f"gi.repository.{_ns}", fromlist=[_ns]), _ns, None)
        if AppIndicator is None:
            from gi.repository import AyatanaAppIndicator3 as AppIndicator  # type: ignore
        break
    except Exception:
        continue

APP_DIR = Path(__file__).resolve().parent
WEB_DIR = APP_DIR / "web"
DATA_DIR = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share")) / "eriipet"
CACHE_DIR = Path(os.environ.get("XDG_CACHE_HOME") or (Path.home() / ".cache")) / "eriipet"
SOCK_PATH = CACHE_DIR / "ipc.sock"
STATE_PATH = DATA_DIR / "state.json"

BASE_W = 320
BASE_H = 365

DEFAULT_STATE: dict[str, Any] = {
    "x": None,
    "y": None,
    "scale": 1.0,
    "text_scale": 1.0,
    "custom_name": "",
    "always_on_top": True,
    "sakura": True,
    "glow": True,
    "nameplate": False,  # Default OFF per user request
    "power_save": False,
    "edge_dock": True,
    "auto_idle": True,
    "no_sleep": False,
    "shake_anger": True,
    "sit_remind": False,
    "sit_every": 45,
    "water_remind": False,
    "water_every": 60,
    "time_greet": True,
    "holiday_greet": True,
    "fullscreen_hide": True,
    "hide_hotkey": "P",
    "docked": None,  # None | "left" | "right"
    "stats": {
        "pats": 0,
        "pokes": 0,
        "feeds": 0,
        "games": 0,
        "golden_eyes": 0,
        "shakes": 0,
        "forgiven": 0,
        "minutes": 0,
        "first_met": None,
    },
}


def load_state() -> dict[str, Any]:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    state = json.loads(json.dumps(DEFAULT_STATE))
    if STATE_PATH.exists():
        try:
            saved = json.loads(STATE_PATH.read_text(encoding="utf-8"))
            for k, v in saved.items():
                if k == "stats" and isinstance(v, dict):
                    state["stats"].update(v)
                else:
                    state[k] = v
        except Exception:
            pass
    if not state["stats"].get("first_met"):
        state["stats"]["first_met"] = time.strftime("%Y-%m-%d")
    return state


def save_state(state: dict[str, Any]) -> None:
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        tmp = STATE_PATH.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(STATE_PATH)
    except Exception:
        pass


def send_ipc(cmd: str) -> dict[str, Any] | None:
    if not SOCK_PATH.exists():
        return None
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.settimeout(1.5)
            s.connect(str(SOCK_PATH))
            s.sendall((cmd + "\n").encode("utf-8"))
            data = s.recv(4096).decode("utf-8", errors="replace").strip()
            return json.loads(data) if data else {"ok": True}
    except Exception:
        return None


def get_work_area() -> tuple[int, int, int, int]:
    display = Gdk.Display.get_default()
    if display is not None:
        mon = display.get_primary_monitor() or display.get_monitor(0)
        if mon is not None:
            wa = mon.get_workarea()
            return (wa.x, wa.y, wa.width, wa.height)
    return (0, 0, 1920, 1080)


def _draw_transparent(_widget: Gtk.Widget, cr: cairo.Context) -> bool:
    cr.save()
    cr.set_operator(cairo.OPERATOR_SOURCE)
    cr.set_source_rgba(0.0, 0.0, 0.0, 0.0)
    cr.paint()
    cr.restore()
    return False


class EriiPetApp:
    def __init__(self) -> None:
        self.state = load_state()
        self.hidden = False
        self.yielding = False
        self.peeking = False
        self._dock_enter_at: float | None = None
        self._dock_leave_at: float | None = None
        self.notebook_win: Gtk.Window | None = None
        self.notebook_wv: WebKit2.WebView | None = None
        self.settings_win: Gtk.Window | None = None
        self.settings_wv: WebKit2.WebView | None = None
        self._hit_rects: list[tuple[int, int, int, int]] = []

        # Drag / shake state
        self._down_root: tuple[float, float] | None = None
        self._down_win: tuple[int, int] = (0, 0)
        self._dragged = False
        self._shook = False
        self._last_dx = 0.0
        self._swing_dir = 0
        self._swings: list[float] = []

        wx, wy, ww, wh = get_work_area()
        self.w = int(round(BASE_W * self.state["scale"]))
        self.h = int(round(BASE_H * self.state["scale"]))
        if self.state["x"] is None or self.state["y"] is None:
            self.x = wx + ww - self.w - 28
            self.y = wy + wh - self.h - 16
        else:
            self.x = int(self.state["x"])
            self.y = int(self.state["y"])

        # WebKit context
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        mgr = WebKit2.WebsiteDataManager(
            base_data_directory=str(DATA_DIR / "webkit-data"),
            base_cache_directory=str(CACHE_DIR / "webkit-cache"),
        )
        self.web_ctx = WebKit2.WebContext.new_with_website_data_manager(mgr)

        # Main transparent window
        self.win = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
        self.win.set_title("上杉绘梨衣 · EriiPet")
        self.win.set_wmclass("eriipet", "EriiPet")
        self.win.set_decorated(False)
        self.win.set_resizable(False)
        self.win.set_skip_taskbar_hint(True)
        self.win.set_skip_pager_hint(True)
        self.win.set_accept_focus(False)

        screen = self.win.get_screen()
        visual = screen.get_rgba_visual()
        if visual is not None:
            self.win.set_visual(visual)
        self.win.set_app_paintable(True)
        self.win.connect("draw", _draw_transparent)

        self.use_layer_shell = bool(GtkLayerShell is not None and GtkLayerShell.is_supported())
        if self.use_layer_shell:
            GtkLayerShell.init_for_window(self.win)
            GtkLayerShell.set_namespace(self.win, "eriipet")
            GtkLayerShell.set_exclusive_zone(self.win, -1)
            GtkLayerShell.set_anchor(self.win, GtkLayerShell.Edge.TOP, True)
            GtkLayerShell.set_anchor(self.win, GtkLayerShell.Edge.LEFT, True)
            GtkLayerShell.set_keyboard_mode(self.win, GtkLayerShell.KeyboardMode.NONE)
            self._apply_layer()
        else:
            self.win.set_type_hint(Gdk.WindowTypeHint.NORMAL)
            self.win.set_position(Gtk.WindowPosition.NONE)
            self.win.set_gravity(Gdk.Gravity.STATIC)
            self._apply_x11_state()

        # WebView
        ucm = WebKit2.UserContentManager()
        ucm.register_script_message_handler("erii")
        ucm.connect("script-message-received::erii", self._on_js_msg)
        self.wv = WebKit2.WebView(web_context=self.web_ctx, user_content_manager=ucm)
        s = self.wv.get_settings()
        s.set_allow_file_access_from_file_urls(True)
        s.set_allow_universal_access_from_file_urls(True)
        s.set_enable_developer_extras(False)
        self.wv.set_background_color(Gdk.RGBA(0.0, 0.0, 0.0, 0.0))

        self.wv.add_events(
            Gdk.EventMask.BUTTON_PRESS_MASK
            | Gdk.EventMask.BUTTON_RELEASE_MASK
            | Gdk.EventMask.POINTER_MOTION_MASK
            | Gdk.EventMask.ENTER_NOTIFY_MASK
            | Gdk.EventMask.LEAVE_NOTIFY_MASK
        )
        self.wv.connect("context-menu", lambda *_a: True)
        self.wv.connect("button-press-event", self._on_button_press)
        self.wv.connect("motion-notify-event", self._on_motion)
        self.wv.connect("button-release-event", self._on_button_release)
        self.wv.connect("enter-notify-event", self._on_enter)
        self.wv.connect("leave-notify-event", self._on_leave)
        self.wv.connect("load-changed", self._on_load_changed)

        self.win.add(self.wv)
        self.win.set_default_size(self.w, self.h)
        self.win.set_size_request(self.w, self.h)
        self.wv.set_zoom_level(float(self.state.get("scale", 1.0)))
        self.wv.load_uri((WEB_DIR / "index.html").as_uri())

        # Tray icon
        self.indicator = None
        self._setup_tray()

        # IPC socket server
        self._ipc_stop = threading.Event()
        self._start_ipc()

        # Timers
        GLib.timeout_add(90, self._poll_modifier_and_dock)
        GLib.timeout_add_seconds(60, self._tick_minute)

        self.win.connect("destroy", self._on_destroy)
        self.win.show_all()
        self._move_to(self.x, self.y)
        if not self.use_layer_shell:
            self._apply_x11_state()

    def _apply_layer(self) -> None:
        if not self.use_layer_shell or GtkLayerShell is None:
            return
        layer = (
            GtkLayerShell.Layer.OVERLAY
            if self.state.get("always_on_top", True)
            else GtkLayerShell.Layer.BOTTOM
        )
        GtkLayerShell.set_layer(self.win, layer)

    def _apply_x11_state(self) -> None:
        self.win.set_skip_taskbar_hint(True)
        self.win.set_skip_pager_hint(True)
        self.win.stick()
        top = bool(self.state.get("always_on_top", True))
        self.win.set_keep_below(False)
        self.win.set_keep_above(top)

    def _move_to(self, x: int, y: int) -> None:
        self.x = int(x)
        self.y = int(y)
        if self.use_layer_shell and GtkLayerShell is not None:
            GtkLayerShell.set_margin(self.win, GtkLayerShell.Edge.LEFT, self.x)
            GtkLayerShell.set_margin(self.win, GtkLayerShell.Edge.TOP, self.y)
        else:
            self.win.move(self.x, self.y)

    def _resize(self, scale: float) -> None:
        scale = max(0.6, min(1.6, float(scale)))
        old_w, old_h = self.w, self.h
        self.state["scale"] = scale
        self.w = int(round(BASE_W * scale))
        self.h = int(round(BASE_H * scale))
        self.x += (old_w - self.w) // 2
        self.y += old_h - self.h
        self.win.set_size_request(self.w, self.h)
        self.win.resize(self.w, self.h)
        self.wv.set_zoom_level(scale)
        self._move_to(self.x, self.y)
        self.js(f"window.EriiAPI && window.EriiAPI.setScale({scale})")
        save_state(self.state)

    def js(self, code: str) -> None:
        try:
            self.wv.evaluate_javascript(code, -1, None, None, None, None)
        except Exception:
            pass

    def _on_load_changed(self, _wv: WebKit2.WebView, ev: WebKit2.LoadEvent) -> None:
        if ev == WebKit2.LoadEvent.FINISHED:
            cfg = json.dumps(self.state, ensure_ascii=False)
            self.js(f"window.EriiAPI && window.EriiAPI.init({cfg})")

    def _on_js_msg(self, _ucm: WebKit2.UserContentManager, js_result: WebKit2.JavascriptResult) -> None:
        try:
            raw = js_result.get_js_value().to_json(0)
            msg = json.loads(raw) if raw else {}
        except Exception:
            return
        if not isinstance(msg, dict):
            return
        kind = msg.get("type")
        if kind == "hit_rects":
            rects = msg.get("rects") or []
            self._hit_rects = [
                (int(r["x"]), int(r["y"]), max(1, int(r["w"])), max(1, int(r["h"])))
                for r in rects
                if isinstance(r, dict)
            ]
            self._apply_input_region()
        elif kind == "stat":
            key = msg.get("key")
            delta = int(msg.get("delta", 1))
            if key in self.state["stats"]:
                self.state["stats"][key] = int(self.state["stats"].get(key, 0)) + delta
                save_state(self.state)
                self._refresh_notebook()
        elif kind == "open_notebook":
            self.open_notebook()
        elif kind == "quit_done":
            self.quit_now()

    def _apply_input_region(self) -> None:
        if self.yielding:
            empty = cairo.Region()
            self.win.input_shape_combine_region(empty)
            return
        if not self._hit_rects:
            self.win.input_shape_combine_region(None)
            return
        region = cairo.Region()
        for x, y, w, h in self._hit_rects:
            region.union(cairo.RectangleInt(x, y, w, h))
        self.win.input_shape_combine_region(region)

    def _poll_modifier_and_dock(self) -> bool:
        if self.hidden:
            return True
        try:
            display = Gdk.Display.get_default()
            seat = display.get_default_seat() if display else None
            ptr = seat.get_pointer() if seat else None
            if ptr is not None:
                _scr, px, py = ptr.get_position()
                # Sync live window position from WM (handles GNOME clamping)
                try:
                    self.x, self.y = self.win.get_position()
                except Exception:
                    pass
                over = (self.x <= px <= self.x + self.w) and (self.y <= py <= self.y + self.h)
                gdk_win = self.win.get_window()
                mod = 0
                if gdk_win is not None:
                    _, _, _, mod = gdk_win.get_device_position(ptr)
                want_yield = over and bool(mod & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.MOD1_MASK))
                if want_yield != self.yielding:
                    self.yielding = want_yield
                    self.win.set_opacity(0.28 if want_yield else 1.0)
                    self._apply_input_region()

                # CrossPet-style debounced dock hover (150ms enter / 300ms leave, NEVER moves OS window!)
                dock = self.state.get("docked")
                if dock and self._down_root is None:
                    strip_w = self.w * (0.65 if self.peeking else 0.48)
                    in_strip_y = (self.y + self.h - 260 * self.state.get("scale", 1.0)) <= py <= (self.y + self.h)
                    if dock == "right":
                        inside = in_strip_y and ((self.x + self.w - strip_w) <= px <= (self.x + self.w + 4))
                    else:
                        inside = in_strip_y and ((self.x - 4) <= px <= (self.x + strip_w))
                    now = time.monotonic()
                    if inside:
                        self._dock_leave_at = None
                        if not self.peeking:
                            if self._dock_enter_at is None:
                                self._dock_enter_at = now
                            elif now - self._dock_enter_at > 0.15:
                                self._dock_enter_at = None
                                self.peeking = True
                                self.js("window.EriiAPI && window.EriiAPI.setPeek(true)")
                    else:
                        self._dock_enter_at = None
                        if self.peeking:
                            if self._dock_leave_at is None:
                                self._dock_leave_at = now
                            elif now - self._dock_leave_at > 0.30:
                                self._dock_leave_at = None
                                self.peeking = False
                                self.js("window.EriiAPI && window.EriiAPI.setPeek(false)")
        except Exception:
            pass
        return True

    def _tick_minute(self) -> bool:
        if not self.hidden:
            self.state["stats"]["minutes"] = int(self.state["stats"].get("minutes", 0)) + 1
            save_state(self.state)
            self._refresh_notebook()
        return True

    # ---- Pointer / Drag / Shake / Edge-dock ----

    def _on_button_press(self, _w: Gtk.Widget, ev: Gdk.EventButton) -> bool:
        if ev.button == 3:
            self._show_context_menu(ev)
            return True
        if ev.button == 1:
            if ev.type == Gdk.EventType._2BUTTON_PRESS:
                self.js("window.EriiAPI && window.EriiAPI.action('notebook')")
                return True
            self._down_root = (ev.x_root, ev.y_root)
            self._down_win = (self.x, self.y)
            self._dragged = False
            self._shook = False
            self._last_dx = 0.0
            self._swing_dir = 0
            self._swings.clear()
            return True
        return False

    def _on_motion(self, _w: Gtk.Widget, ev: Gdk.EventMotion) -> bool:
        if self._down_root is None:
            return False
        dx = ev.x_root - self._down_root[0]
        dy = ev.y_root - self._down_root[1]
        if not self._dragged and (abs(dx) > 5 or abs(dy) > 5):
            self._dragged = True
            if self.state.get("docked"):
                self.state["docked"] = None
                self.js("window.EriiAPI && window.EriiAPI.setDocked(null)")
        if self._dragged:
            nx = int(self._down_win[0] + dx)
            ny = int(self._down_win[1] + dy)
            self._move_to(nx, ny)
            # Detect rapid horizontal shaking
            step = dx - self._last_dx
            self._last_dx = dx
            if abs(step) > 12 and self.state.get("shake_anger", True):
                cur_dir = 1 if step > 0 else -1
                if self._swing_dir != 0 and cur_dir != self._swing_dir:
                    now = time.monotonic()
                    self._swings = [t for t in self._swings if now - t < 0.9]
                    self._swings.append(now)
                    if len(self._swings) >= 2 and not self._shook:
                        self._shook = True
                        self.js("window.EriiAPI && window.EriiAPI.shaken()")
                self._swing_dir = cur_dir
            return True
        return False

    def _on_button_release(self, _w: Gtk.Widget, ev: Gdk.EventButton) -> bool:
        if ev.button != 1 or self._down_root is None:
            return False
        was_dragged = self._dragged
        self._down_root = None
        self._dragged = False
        if not was_dragged:
            self.js("window.EriiAPI && window.EriiAPI.action('pat')")
            return True
        # Edge docking check (CrossPet dock_side formula; window sits FLUSH on edge so GNOME never clamps!)
        wx, wy, ww, wh = get_work_area()
        dock = None
        if self.state.get("edge_dock", True) and not self._shook:
            mid_x = self.x + self.w / 2.0
            reach = self.w * 0.42
            if mid_x - wx < reach:
                dock = "left"
                self._move_to(wx, max(wy, min(wy + wh - self.h, self.y)))
            elif (wx + ww) - mid_x < reach:
                dock = "right"
                self._move_to(wx + ww - self.w, max(wy, min(wy + wh - self.h, self.y)))
        self.peeking = False
        self._dock_enter_at = None
        self._dock_leave_at = None
        self.state["docked"] = dock
        self.state["x"] = self.x
        self.state["y"] = self.y
        save_state(self.state)
        self.js(f"window.EriiAPI && window.EriiAPI.setDocked({json.dumps(dock)})")
        return True

    def _on_enter(self, _w: Gtk.Widget, _ev: Gdk.EventCrossing) -> bool:
        return False

    def _on_leave(self, _w: Gtk.Widget, _ev: Gdk.EventCrossing) -> bool:
        return False

    # ---- Context Menu ----

    def _build_menu(self) -> Gtk.Menu:
        menu = Gtk.Menu()

        def add_item(label: str, cb: Any) -> None:
            it = Gtk.MenuItem(label=label)
            it.connect("activate", lambda _w: cb())
            menu.append(it)

        def add_check(label: str, active: bool, cb: Any) -> None:
            it = Gtk.CheckMenuItem(label=label)
            it.set_active(active)
            it.connect("toggled", lambda w: cb(w.get_active()))
            menu.append(it)

        add_item("摸摸头", lambda: self.js("window.EriiAPI.action('pat')"))
        add_item("戳一下", lambda: self.js("window.EriiAPI.action('poke')"))

        # Feed submenu
        feed_item = Gtk.MenuItem(label="投喂零食")
        feed_menu = Gtk.Menu()
        for food_id, food_label in (
            ("takoyaki", "章鱼烧"),
            ("daifuku", "草莓大福"),
            ("milk", "热牛奶"),
        ):
            fi = Gtk.MenuItem(label=food_label)
            fi.connect("activate", lambda _w, fid=food_id: self.js(f"window.EriiAPI.feed('{fid}')"))
            feed_menu.append(fi)
        feed_item.set_submenu(feed_menu)
        menu.append(feed_item)

        # Play submenu
        play_item = Gtk.MenuItem(label="陪绘梨衣玩")
        play_menu = Gtk.Menu()
        for act_id, act_label in (
            ("gaming", "打 Switch 游戏机"),
            ("ducky", "抱小黄鸭"),
            ("sakura", "看樱花飘落"),
            ("notebook", "举小本子写字"),
            ("sleep", "抱着小黄鸭小睡"),
        ):
            pi = Gtk.MenuItem(label=act_label)
            pi.connect("activate", lambda _w, aid=act_id: self.js(f"window.EriiAPI.action('{aid}')"))
            play_menu.append(pi)
        play_item.set_submenu(play_menu)
        menu.append(play_item)

        add_item("黄金瞳彩蛋（言灵·审判）", lambda: self.js("window.EriiAPI.action('golden_eyes')"))
        add_item("绘梨衣的小本子…", self.open_notebook)

        menu.append(Gtk.SeparatorMenuItem())

        # Quick zoom submenu
        zoom_item = Gtk.MenuItem(label="快速缩放")
        zoom_menu = Gtk.Menu()
        for sc in (0.7, 0.85, 1.0, 1.2, 1.4, 1.6):
            si = Gtk.CheckMenuItem(label=f"{int(round(sc * 100))}%")
            si.set_active(abs(self.state["scale"] - sc) < 0.04)
            si.connect("toggled", lambda w, val=sc: w.get_active() and self._resize(val))
            zoom_menu.append(si)
        zoom_item.set_submenu(zoom_menu)
        menu.append(zoom_item)

        add_item("设置…", self.open_settings)
        add_item("重置到右下角", self.bring_to_front)
        add_item("暂时隐藏" if not self.hidden else "叫她出来", self.toggle_hidden)

        menu.append(Gtk.SeparatorMenuItem())
        add_item("退出（挥手道别）", self.graceful_quit)

        menu.show_all()
        return menu

    def _show_context_menu(self, ev: Gdk.EventButton) -> None:
        menu = self._build_menu()
        menu.popup_at_pointer(ev)

    def _toggle_setting(self, key: str, val: bool) -> None:
        self.state[key] = bool(val)
        save_state(self.state)
        self.js(f"window.EriiAPI && window.EriiAPI.updateConfig({json.dumps(self.state, ensure_ascii=False)})")

    def _set_always_on_top(self, val: bool) -> None:
        self.state["always_on_top"] = bool(val)
        save_state(self.state)
        if self.use_layer_shell:
            self._apply_layer()
        else:
            self._apply_x11_state()

    def bring_to_front(self) -> None:
        wx, wy, ww, wh = get_work_area()
        self.hidden = False
        self.state["docked"] = None
        self.win.show_all()
        self._move_to(wx + ww - self.w - 28, wy + wh - self.h - 16)
        self.state["x"] = self.x
        self.state["y"] = self.y
        save_state(self.state)
        self.js("window.EriiAPI && window.EriiAPI.setDocked(null)")
        self.js("window.EriiAPI && window.EriiAPI.action('happy')")

    def toggle_hidden(self) -> None:
        self.hidden = not self.hidden
        if self.hidden:
            self.win.hide()
        else:
            self.win.show_all()
            self._move_to(self.x, self.y)
            self.js("window.EriiAPI && window.EriiAPI.action('happy')")

    def open_settings(self) -> None:
        if self.settings_win is not None:
            self.settings_win.present()
            self._refresh_settings()
            return
        win = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
        win.set_title("上杉绘梨衣 · 设置")
        win.set_default_size(560, 620)
        win.set_position(Gtk.WindowPosition.CENTER)

        ucm = WebKit2.UserContentManager()
        ucm.register_script_message_handler("erii_settings")
        ucm.connect("script-message-received::erii_settings", self._on_settings_msg)
        wv = WebKit2.WebView(web_context=self.web_ctx, user_content_manager=ucm)
        s = wv.get_settings()
        s.set_allow_file_access_from_file_urls(True)
        s.set_allow_universal_access_from_file_urls(True)
        wv.connect("load-changed", lambda _w, ev: ev == WebKit2.LoadEvent.FINISHED and self._refresh_settings())
        wv.load_uri((WEB_DIR / "settings.html").as_uri())

        win.add(wv)
        win.connect("destroy", lambda _w: (setattr(self, "settings_win", None), setattr(self, "settings_wv", None)))
        win.show_all()
        self.settings_win = win
        self.settings_wv = wv

    def _refresh_settings(self) -> None:
        if self.settings_wv is not None:
            cfg = dict(self.state)
            cfg["autostart"] = (Path.home() / ".config" / "autostart" / "eriipet.desktop").exists()
            self.settings_wv.evaluate_javascript(
                f"window.renderSettings && window.renderSettings({json.dumps(cfg, ensure_ascii=False)})",
                -1, None, None, None, None,
            )

    def _on_settings_msg(self, _ucm: WebKit2.UserContentManager, js_result: WebKit2.JavascriptResult) -> None:
        try:
            msg = json.loads(js_result.get_js_value().to_json(0) or "{}")
        except Exception:
            return
        kind = msg.get("type")
        if kind == "recenter":
            self.bring_to_front()
        elif kind == "open_notebook":
            self.open_notebook()
        elif kind == "patch" and isinstance(msg.get("patch"), dict):
            p = msg["patch"]
            if "scale" in p:
                self._resize(float(p["scale"]))
            if "always_on_top" in p:
                self._set_always_on_top(bool(p["always_on_top"]))
            if "autostart" in p:
                autostart_file = Path.home() / ".config" / "autostart" / "eriipet.desktop"
                if p["autostart"]:
                    autostart_file.parent.mkdir(parents=True, exist_ok=True)
                    autostart_file.write_text(
                        f"[Desktop Entry]\nType=Application\nName=EriiPet\nExec=python3 {APP_DIR / 'main.py'}\nTerminal=false\n",
                        encoding="utf-8",
                    )
                elif autostart_file.exists():
                    autostart_file.unlink()
            for k, v in p.items():
                if k not in ("scale", "always_on_top", "autostart"):
                    self.state[k] = v
            if not self.state.get("edge_dock", True) and self.state.get("docked"):
                self.state["docked"] = None
                self.js("window.EriiAPI && window.EriiAPI.setDocked(null)")
            save_state(self.state)
            self.js(f"window.EriiAPI && window.EriiAPI.updateConfig({json.dumps(self.state, ensure_ascii=False)})")

    # ---- Diary Notebook Window ----

    def open_notebook(self) -> None:
        if self.notebook_win is not None:
            self.notebook_win.present()
            self._refresh_notebook()
            return
        win = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
        win.set_title("绘梨衣的小本子 · 互动日记")
        win.set_wmclass("eriipet-notebook", "EriiPet")
        win.set_default_size(520, 620)
        win.set_position(Gtk.WindowPosition.CENTER)

        wv = WebKit2.WebView(web_context=self.web_ctx)
        s = wv.get_settings()
        s.set_allow_file_access_from_file_urls(True)
        s.set_allow_universal_access_from_file_urls(True)
        wv.connect("load-changed", lambda _w, ev: ev == WebKit2.LoadEvent.FINISHED and self._refresh_notebook())
        wv.load_uri((WEB_DIR / "notebook.html").as_uri())

        win.add(wv)
        win.connect("destroy", self._on_notebook_close)
        win.show_all()
        self.notebook_win = win
        self.notebook_wv = wv

    def _on_notebook_close(self, _w: Gtk.Widget) -> None:
        self.notebook_win = None
        self.notebook_wv = None

    def _refresh_notebook(self) -> None:
        if self.notebook_wv is not None:
            data = json.dumps(self.state["stats"], ensure_ascii=False)
            self.notebook_wv.evaluate_javascript(
                f"window.renderDiary && window.renderDiary({data})", -1, None, None, None, None
            )

    # ---- Tray Icon ----

    def _setup_tray(self) -> None:
        if AppIndicator is None:
            return
        try:
            icon_path = str(APP_DIR / "icon.png")
            ind = AppIndicator.Indicator.new(
                "eriipet",
                icon_path if Path(icon_path).exists() else "face-smile",
                AppIndicator.IndicatorCategory.APPLICATION_STATUS,
            )
            ind.set_status(AppIndicator.IndicatorStatus.ACTIVE)
            ind.set_title("上杉绘梨衣 · EriiPet")
            ind.set_menu(self._build_menu())
            self.indicator = ind
        except Exception:
            self.indicator = None

    # ---- IPC ----

    def _start_ipc(self) -> None:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        if SOCK_PATH.exists():
            try:
                SOCK_PATH.unlink()
            except OSError:
                pass
        srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        srv.bind(str(SOCK_PATH))
        srv.listen(4)
        srv.settimeout(0.5)

        def loop() -> None:
            while not self._ipc_stop.is_set():
                try:
                    conn, _ = srv.accept()
                except socket.timeout:
                    continue
                except OSError:
                    break
                with conn:
                    try:
                        cmd = conn.recv(1024).decode("utf-8", errors="replace").strip()
                    except Exception:
                        cmd = ""
                    resp: dict[str, Any] = {"ok": True, "pid": os.getpid(), "hidden": self.hidden}
                    if cmd == "toggle":
                        GLib.idle_add(self.toggle_hidden)
                    elif cmd == "show" or cmd == "front":
                        GLib.idle_add(self.bring_to_front)
                    elif cmd == "hide":
                        GLib.idle_add(lambda: (setattr(self, "hidden", True), self.win.hide(), False)[2])
                    elif cmd == "quit":
                        GLib.idle_add(self.graceful_quit)
                    try:
                        conn.sendall((json.dumps(resp) + "\n").encode("utf-8"))
                    except Exception:
                        pass
            try:
                srv.close()
            except Exception:
                pass

        threading.Thread(target=loop, daemon=True).start()

    def graceful_quit(self) -> None:
        self.js("window.EriiAPI && window.EriiAPI.farewell()")
        GLib.timeout_add(1350, self.quit_now)

    def quit_now(self) -> bool:
        self._ipc_stop.set()
        save_state(self.state)
        if SOCK_PATH.exists():
            try:
                SOCK_PATH.unlink()
            except OSError:
                pass
        Gtk.main_quit()
        return False

    def _on_destroy(self, _w: Gtk.Widget) -> None:
        self.quit_now()


def main() -> None:
    args = set(sys.argv[1:])
    if "--status" in args:
        res = send_ipc("status")
        print(json.dumps(res or {"ok": False, "running": False}, ensure_ascii=False))
        return
    if "--quit" in args:
        res = send_ipc("quit")
        print(json.dumps(res or {"ok": True, "running": False}, ensure_ascii=False))
        return
    if "--toggle" in args:
        if send_ipc("toggle") is not None:
            return
    if "--show" in args or "--bring-to-front" in args:
        if send_ipc("front") is not None:
            return
    if "--hide" in args:
        send_ipc("hide")
        return

    # Single-instance check
    if send_ipc("front") is not None:
        return

    signal.signal(signal.SIGINT, lambda *_: Gtk.main_quit())
    signal.signal(signal.SIGTERM, lambda *_: Gtk.main_quit())
    EriiPetApp()
    Gtk.main()


if __name__ == "__main__":
    main()
