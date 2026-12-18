#!/usr/bin/env python3
"""EriiPet — Standalone Uesugi Erii (上杉绘梨衣) Desktop Pet for Linux.

Zero binding to any website, software, or AI model. Pure desktop companion
built with Python 3 + GTK 3 + WebKit2GTK 4.1 + gtk-layer-shell / X11 fallback.
"""

from __future__ import annotations

import json
import math
import os
import re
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
    "skin": "default",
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


VALID_SKINS = ("default", "xiyue", "summer")

SKIN_LABELS = (
    ("default", "原版 · 红白巫女"),
    ("xiyue", "汐月神枢"),
    ("summer", "夏日小黄鸭海盗"),
)

PLAY_MENUS = {
    "default": (
        ("gaming", "打 Switch 游戏机"),
        ("ducky", "抱小黄鸭"),
        ("sakura", "看樱花飘落"),
        ("notebook", "举小本子写字"),
        ("sleep", "抱着小黄鸭小睡"),
    ),
    "xiyue": (
        ("xiyue_dragon", "✦ 敕月审判"),
        ("xiyue_butterfly", "胧月蝶舞"),
        ("sleep", "胧月轻眠"),
    ),
    "summer": (
        ("summer_watergun", "水枪滋水！"),
        ("summer_float", "泳圈漂浮"),
        ("sleep", "泳圈午睡"),
    ),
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
    if state.get("skin") not in VALID_SKINS:
        state["skin"] = "default"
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


def _monitor_for_point(display: Gdk.Display, cx: int | None, cy: int | None) -> Any:
    mon = None
    if cx is not None and cy is not None:
        try:
            mon = display.get_monitor_at_point(int(cx), int(cy))
        except Exception:
            mon = None
        if mon is None:
            for i in range(display.get_n_monitors()):
                cand = display.get_monitor(i)
                g = cand.get_geometry()
                if g.x <= cx < g.x + g.width and g.y <= cy < g.y + g.height:
                    mon = cand
                    break
    return mon or display.get_primary_monitor() or (display.get_monitor(0) if display.get_n_monitors() > 0 else None)


def get_work_area(cx: int | None = None, cy: int | None = None) -> tuple[int, int, int, int]:
    display = Gdk.Display.get_default()
    if display is not None:
        mon = _monitor_for_point(display, cx, cy)
        if mon is not None:
            wa = mon.get_workarea()
            return (wa.x, wa.y, wa.width, wa.height)
    return (0, 0, 1920, 1080)


def has_neighbor_monitor(side: str, x: int, y: int, w: int, h: int) -> bool:
    display = Gdk.Display.get_default()
    if display is None:
        return False
    cur = _monitor_for_point(display, int(x + w / 2), int(y + h / 2))
    if cur is None:
        return False
    cg = cur.get_geometry()
    for i in range(display.get_n_monitors()):
        other = display.get_monitor(i)
        if other == cur:
            continue
        og = other.get_geometry()
        if og.y < y + h and (og.y + og.height) > y:
            if side == "left" and abs((og.x + og.width) - cg.x) < 4:
                return True
            if side == "right" and abs(og.x - (cg.x + cg.width)) < 4:
                return True
    return False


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
        self._tray_menu: Gtk.Menu | None = None
        self._ctx_menu: Gtk.Menu | None = None
        self._tray_refresh_id: int | None = None
        self._pin_timer_id: int | None = None
        self._pending_pos: tuple[int, int, int, int] | None = None
        self._resize_gen = 0
        self._last_move_at = 0.0

        # Drag / shake state
        self._down_root: tuple[float, float] | None = None
        self._down_win: tuple[int, int] = (0, 0)
        self._dragged = False
        self._shook = False
        self._last_dx = 0.0
        self._swing_dir = 0
        self._swings: list[float] = []

        self.state["scale"] = round(max(0.6, min(1.6, float(self.state.get("scale", 1.0)))), 2)
        if not self.state.get("edge_dock", True):
            self.state["docked"] = None
        elif self.state.get("docked") not in (None, "left", "right"):
            self.state["docked"] = None

        self.w = int(round(BASE_W * self.state["scale"]))
        self.h = int(round(BASE_H * self.state["scale"]))
        if self.state["x"] is None or self.state["y"] is None:
            wx, wy, ww, wh = get_work_area()
            self.x = wx + ww - self.w - 28
            self.y = wy + wh - self.h - 16
        else:
            raw_x = int(self.state["x"])
            raw_y = int(self.state["y"])
            wx, wy, ww, wh = get_work_area(raw_x + self.w // 2, raw_y + self.h // 2)
            dock = self.state.get("docked")
            if dock == "left":
                self.x = wx
                self.y = max(wy, min(wy + wh - self.h, raw_y))
            elif dock == "right":
                self.x = wx + ww - self.w
                self.y = max(wy, min(wy + wh - self.h, raw_y))
            else:
                self.x = max(wx, min(wx + ww - self.w, raw_x))
                self.y = max(wy, min(wy + wh - self.h, raw_y))
        self.state["x"] = self.x
        self.state["y"] = self.y
        self._win_x, self._win_y, self._win_w, self._win_h = self.x, self.y, self.w, self.h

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
        self.win.set_resizable(True)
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
        self.wv.set_size_request(1, 1)
        self.win.set_default_size(self.w, self.h)
        self._apply_window_size(self.w, self.h)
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

        self.win.connect("configure-event", self._on_configure)
        self.win.connect("destroy", self._on_destroy)
        if not self.use_layer_shell and self.state.get("docked") in ("left", "right"):
            self._pending_pos = (self.x, self.y, self.w, self.h)
        self.win.show_all()
        self._last_move_at = time.monotonic()
        self._move_to(self.x, self.y)
        if not self.use_layer_shell:
            self._apply_x11_state()
            if self.state.get("docked") in ("left", "right"):
                self._schedule_dock_pin()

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

    def _apply_window_size(self, w: int, h: int) -> None:
        iw, ih = max(1, int(w)), max(1, int(h))
        if not self.use_layer_shell:
            geom = Gdk.Geometry()
            geom.min_width = iw
            geom.max_width = iw
            geom.min_height = ih
            geom.max_height = ih
            self.win.set_geometry_hints(
                None,
                geom,
                Gdk.WindowHints.MIN_SIZE | Gdk.WindowHints.MAX_SIZE,
            )
        else:
            self.win.set_size_request(iw, ih)
        self.win.resize(iw, ih)

    def _on_configure(self, _w: Gtk.Widget, ev: Any) -> bool:
        try:
            if not self.use_layer_shell:
                px, py = self.win.get_position()
                sw, sh = self.win.get_size()
                self._win_x, self._win_y = int(px), int(py)
                self._win_w, self._win_h = int(sw), int(sh)
                if self._down_root is None and self._pending_pos is not None:
                    tx, ty, tw, th = self._pending_pos
                    if self._win_w == tw and self._win_h == th:
                        if abs(self._win_x - tx) > 1 or abs(self._win_y - ty) > 1:
                            self.x, self.y = tx, ty
                            self._last_move_at = time.monotonic()
                            self.win.move(tx, ty)
                        else:
                            self._pending_pos = None
                            self._apply_input_region()
            else:
                self._win_x, self._win_y = self.x, self.y
                self._win_w, self._win_h = int(ev.width), int(ev.height)
        except Exception:
            pass
        return False

    def _move_to(self, x: int, y: int) -> None:
        self.x = int(x)
        self.y = int(y)
        self._last_move_at = time.monotonic()
        if self.use_layer_shell and GtkLayerShell is not None:
            GtkLayerShell.set_margin(self.win, GtkLayerShell.Edge.LEFT, self.x)
            GtkLayerShell.set_margin(self.win, GtkLayerShell.Edge.TOP, self.y)
        else:
            self.win.move(self.x, self.y)
        self._win_x, self._win_y = self.x, self.y

    def _dock_anchor_x(self, dock: str, width: int, wx: int, ww: int) -> int:
        return wx if dock == "left" else wx + ww - width

    def _schedule_dock_pin(self) -> None:
        if self._pin_timer_id is not None:
            GLib.source_remove(self._pin_timer_id)
            self._pin_timer_id = None
        gen = self._resize_gen

        def _pin() -> bool:
            self._pin_timer_id = None
            if gen != self._resize_gen or self._down_root is not None:
                return False
            dock = self.state.get("docked")
            if dock not in ("left", "right"):
                return False
            wx, wy, ww, wh = get_work_area(self.x + self.w // 2, self.y + self.h // 2)
            target_x = self._dock_anchor_x(dock, self.w, wx, ww)
            target_y = max(wy, min(wy + wh - self.h, self.y))
            try:
                cur_x, cur_y = (self.x, self.y) if self.use_layer_shell else self.win.get_position()
                cur_w, cur_h = (self.w, self.h) if self.use_layer_shell else self.win.get_size()
            except Exception:
                cur_x, cur_y, cur_w, cur_h = self.x, self.y, self.w, self.h
            if abs(cur_x - target_x) > 1 or abs(cur_y - target_y) > 1 or abs(cur_w - self.w) > 1 or abs(cur_h - self.h) > 1:
                self.x, self.y = target_x, target_y
                self.state["x"], self.state["y"] = target_x, target_y
                if not self.use_layer_shell:
                    self._pending_pos = (target_x, target_y, self.w, self.h)
                self._apply_window_size(self.w, self.h)
                self._move_to(target_x, target_y)
                self._win_x, self._win_y, self._win_w, self._win_h = target_x, target_y, self.w, self.h
                self._apply_input_region()
                save_state(self.state)
            return False

        self._pin_timer_id = GLib.timeout_add(65, _pin)

    def _resize(self, scale: float, from_settings: bool = False) -> None:
        scale = round(max(0.6, min(1.6, float(scale))), 2)
        if not self.use_layer_shell and self._pending_pos is None and (time.monotonic() - self._last_move_at) > 0.25 and self._down_root is None:
            try:
                self.x, self.y = self.win.get_position()
            except Exception:
                pass
        old_w, old_h = self.w, self.h
        old_x, old_y = self.x, self.y
        wx, wy, ww, wh = get_work_area(old_x + old_w // 2, old_y + old_h // 2)
        new_w = int(round(BASE_W * scale))
        new_h = int(round(BASE_H * scale))
        dock = self.state.get("docked")
        if dock == "left":
            nx = wx
            ny = max(wy, min(wy + wh - new_h, old_y + (old_h - new_h) // 2))
        elif dock == "right":
            nx = wx + ww - new_w
            ny = max(wy, min(wy + wh - new_h, old_y + (old_h - new_h) // 2))
        else:
            nx = max(wx, min(wx + ww - new_w, old_x + (old_w - new_w) // 2))
            ny = max(wy, min(wy + wh - new_h, old_y + (old_h - new_h)))

        self.state["scale"] = scale
        self.w = new_w
        self.h = new_h
        self.x = int(nx)
        self.y = int(ny)
        self.state["x"] = self.x
        self.state["y"] = self.y
        self._last_move_at = time.monotonic()
        self._resize_gen += 1
        self._pending_pos = None if self.use_layer_shell else (self.x, self.y, self.w, self.h)
        self._win_x, self._win_y, self._win_w, self._win_h = self.x, self.y, self.w, self.h

        self._apply_window_size(self.w, self.h)
        self._move_to(self.x, self.y)
        self.wv.set_zoom_level(scale)
        self._apply_input_region()
        self.js(f"window.EriiAPI && window.EriiAPI.setScale({scale})")
        if dock in ("left", "right"):
            self._schedule_dock_pin()
        save_state(self.state)
        self._schedule_tray_refresh(40 if not from_settings else 150)
        if not from_settings:
            self._refresh_settings()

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

    def _scaled_hit_rects(self) -> list[tuple[int, int, int, int]]:
        z = float(self.state.get("scale", 1.0))
        out: list[tuple[int, int, int, int]] = []
        for x, y, w, h in self._hit_rects:
            rx = max(0, min(self.w - 1, int(math.floor(x * z))))
            ry = max(0, min(self.h - 1, int(math.floor(y * z))))
            rw = max(1, min(self.w - rx, int(math.ceil((x + w) * z)) - rx))
            rh = max(1, min(self.h - ry, int(math.ceil((y + h) * z)) - ry))
            out.append((rx, ry, rw, rh))
        return out

    def _apply_input_region(self) -> None:
        if self.hidden or self.yielding:
            self.win.input_shape_combine_region(cairo.Region())
        elif self._down_root is not None or not self._hit_rects:
            self.win.input_shape_combine_region(None)
        else:
            region = cairo.Region()
            for rx, ry, rw, rh in self._scaled_hit_rects():
                region.union(cairo.RectangleInt(rx, ry, rw, rh))
            self.win.input_shape_combine_region(region)
        if self.use_layer_shell and GtkLayerShell is not None:
            try:
                GtkLayerShell.try_force_commit(self.win)
            except Exception:
                pass

    def _set_dock(self, side: str | None) -> None:
        dock = side if side in ("left", "right") else None
        if dock and not self.state.get("edge_dock", True):
            dock = None
        self.peeking = False
        self._dock_enter_at = None
        self._dock_leave_at = None
        self.state["docked"] = dock
        if dock in ("left", "right"):
            wx, wy, ww, wh = get_work_area(self.x + self.w // 2, self.y + self.h // 2)
            nx = self._dock_anchor_x(dock, self.w, wx, ww)
            ny = max(wy, min(wy + wh - self.h, self.y))
            self._pending_pos = None if self.use_layer_shell else (nx, ny, self.w, self.h)
            self._move_to(nx, ny)
            self._schedule_dock_pin()
        else:
            self._pending_pos = None
        self.state["x"] = self.x
        self.state["y"] = self.y
        self._apply_input_region()
        save_state(self.state)
        self.js(f"window.EriiAPI && window.EriiAPI.setDocked({json.dumps(dock)})")

    def _set_peek(self, want: bool) -> None:
        dock = self.state.get("docked")
        if dock not in ("left", "right"):
            return
        self._dock_enter_at = None
        self._dock_leave_at = None
        if bool(want) == self.peeking:
            return
        self.peeking = bool(want)
        self.js(f"window.EriiAPI && window.EriiAPI.setPeek({str(self.peeking).lower()})")

    def _poll_modifier_and_dock(self) -> bool:
        if self.hidden:
            return True
        try:
            display = Gdk.Display.get_default()
            seat = display.get_default_seat() if display else None
            ptr = seat.get_pointer() if seat else None
            if ptr is not None:
                _scr, px, py = ptr.get_position()
                # Sync live window position ONLY when idle and settled (never during drag or pending resize!)
                if not self.use_layer_shell and self._down_root is None and self._pending_pos is None and (time.monotonic() - self._last_move_at) > 0.25:
                    try:
                        gx, gy = self.win.get_position()
                        self.x, self.y = int(gx), int(gy)
                        self._win_x, self._win_y = self.x, self.y
                    except Exception:
                        pass

                dock = self.state.get("docked")
                scaled = self._scaled_hit_rects()
                lx = px - self.x
                ly = py - self.y
                if scaled:
                    pad_l = 8 if dock == "left" else 0
                    pad_r = 8 if dock == "right" else 0
                    over_hit = any(
                        (rx - pad_l) <= lx <= (rx + rw + pad_r) and (ry - 4) <= ly <= (ry + rh + 4)
                        for rx, ry, rw, rh in scaled
                    )
                else:
                    over_hit = (0 <= lx <= self.w) and (0 <= ly <= self.h)

                gdk_win = self.win.get_window()
                mod = 0
                if gdk_win is not None:
                    _, _, _, mod = gdk_win.get_device_position(ptr)
                want_yield = over_hit and bool(mod & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.MOD1_MASK))
                if want_yield != self.yielding:
                    self.yielding = want_yield
                    self.win.set_opacity(0.28 if want_yield else 1.0)
                    self._apply_input_region()
                    self.js(f"window.EriiAPI && window.EriiAPI.setYield({str(want_yield).lower()})")

                # CrossPet-style debounced dock hover using exact scaled hit rects!
                if dock in ("left", "right") and self._down_root is None:
                    now = time.monotonic()
                    if over_hit:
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
            if not self.use_layer_shell and self._pending_pos is None and (time.monotonic() - self._last_move_at) > 0.25:
                try:
                    self.x, self.y = self.win.get_position()
                except Exception:
                    pass
            self._pending_pos = None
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
        if not (ev.state & Gdk.ModifierType.BUTTON1_MASK):
            self._down_root = None
            self._dragged = False
            self._apply_input_region()
            return False
        dx = ev.x_root - self._down_root[0]
        dy = ev.y_root - self._down_root[1]
        if not self._dragged and (abs(dx) > 5 or abs(dy) > 5):
            self._dragged = True
            self._pending_pos = None
            self._resize_gen += 1
            if self.state.get("docked") or self.peeking:
                self.state["docked"] = None
                self.peeking = False
                self._dock_enter_at = None
                self._dock_leave_at = None
                save_state(self.state)
                self.js("window.EriiAPI && window.EriiAPI.setDocked(null)")
            self._apply_input_region()
        if self._dragged:
            raw_nx = int(self._down_win[0] + dx)
            raw_ny = int(self._down_win[1] + dy)
            _, wy, _, _ = get_work_area(raw_nx + self.w // 2, raw_ny + self.h // 2)
            nx = raw_nx
            ny = max(wy - int(90 * float(self.state.get("scale", 1.0))), raw_ny)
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
            self._apply_input_region()
            z = max(0.1, float(self.state.get("scale", 1.0)))
            cx = round(float(ev.x) / z, 1)
            cy = round(float(ev.y) / z, 1)
            self.js(f"window.EriiAPI && window.EriiAPI.clickAt({cx}, {cy})")
            return True
        # Edge docking check across active monitor (skip inner edge between dual monitors)
        wx, wy, ww, wh = get_work_area(self.x + self.w // 2, self.y + self.h // 2)
        dock = None
        if self.state.get("edge_dock", True) and not self._shook:
            mid_x = self.x + self.w / 2.0
            reach = self.w * 0.42
            if mid_x - wx < reach and not has_neighbor_monitor("left", self.x, self.y, self.w, self.h):
                dock = "left"
                self._move_to(wx, max(wy, min(wy + wh - self.h, self.y)))
            elif (wx + ww) - mid_x < reach and not has_neighbor_monitor("right", self.x, self.y, self.w, self.h):
                dock = "right"
                self._move_to(wx + ww - self.w, max(wy, min(wy + wh - self.h, self.y)))
        if dock is None:
            clamped_x = max(wx - self.w // 3, min(wx + ww - (self.w * 2) // 3, self.x))
            clamped_y = max(wy, min(wy + wh - self.h, self.y))
            if clamped_x != self.x or clamped_y != self.y:
                self._move_to(clamped_x, clamped_y)
        self.peeking = False
        self._dock_enter_at = None
        self._dock_leave_at = None
        self.state["docked"] = dock
        self.state["x"] = self.x
        self.state["y"] = self.y
        self._apply_input_region()
        save_state(self.state)
        self.js(f"window.EriiAPI && window.EriiAPI.setDocked({json.dumps(dock)})")
        if dock in ("left", "right"):
            self._pending_pos = None if self.use_layer_shell else (self.x, self.y, self.w, self.h)
            self._schedule_dock_pin()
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

        # Skin submenu (CrossPet CheckMenuItem pattern: set_active BEFORE activate signal!)
        skin_item = Gtk.MenuItem(label="换皮肤")
        skin_menu = Gtk.Menu()
        cur_skin = self.state.get("skin", "default")
        for sid, slabel in SKIN_LABELS:
            si = Gtk.CheckMenuItem(label=slabel)
            si.set_active(cur_skin == sid)
            si.connect("activate", lambda _w, s=sid: self._set_skin(s))
            skin_menu.append(si)
        skin_item.set_submenu(skin_menu)
        menu.append(skin_item)

        # Play submenu (dynamic per active skin)
        play_item = Gtk.MenuItem(label="陪绘梨衣玩")
        play_menu = Gtk.Menu()
        for act_id, act_label in PLAY_MENUS.get(cur_skin, PLAY_MENUS["default"]):
            pi = Gtk.MenuItem(label=act_label)
            pi.connect("activate", lambda _w, aid=act_id: self.js(f"window.EriiAPI.action('{aid}')"))
            play_menu.append(pi)
        play_item.set_submenu(play_menu)
        menu.append(play_item)

        add_item("黄金瞳彩蛋（言灵·审判）", lambda: self.js("window.EriiAPI.action('golden_eyes')"))
        add_item("绘梨衣的小本子…", self.open_notebook)

        menu.append(Gtk.SeparatorMenuItem())

        # Quick zoom submenu (strict single checkmark via full menu rebuild on activate)
        zoom_item = Gtk.MenuItem(label="快速缩放")
        zoom_menu = Gtk.Menu()
        cur_scale = float(self.state.get("scale", 1.0))
        for sc in (0.7, 0.85, 1.0, 1.2, 1.4, 1.6):
            si = Gtk.CheckMenuItem(label=f"{int(round(sc * 100))}%")
            si.set_active(abs(cur_scale - sc) < 0.04)
            si.connect("activate", lambda _w, val=sc: self._resize(val))
            zoom_menu.append(si)
        zoom_item.set_submenu(zoom_menu)
        menu.append(zoom_item)

        add_item("设置 / 换装…", self.open_settings)
        add_item("重置到右下角", self.bring_to_front)
        add_item("暂时隐藏" if not self.hidden else "叫她出来", self.toggle_hidden)

        menu.append(Gtk.SeparatorMenuItem())
        add_item("退出（挥手道别）", self.graceful_quit)

        menu.show_all()
        return menu

    def _refresh_tray_menu(self) -> None:
        if self.indicator is None:
            return
        try:
            menu = self._build_menu()
            self._tray_menu = menu
            self.indicator.set_menu(menu)
        except Exception:
            pass

    def _schedule_tray_refresh(self, delay_ms: int = 120) -> None:
        if self._tray_refresh_id is not None:
            GLib.source_remove(self._tray_refresh_id)
            self._tray_refresh_id = None

        def _run() -> bool:
            self._tray_refresh_id = None
            self._refresh_tray_menu()
            return False

        self._tray_refresh_id = GLib.timeout_add(max(10, int(delay_ms)), _run)

    def _show_context_menu(self, ev: Gdk.EventButton) -> None:
        menu = self._build_menu()
        self._ctx_menu = menu
        menu.popup_at_pointer(ev)

    def _set_skin(self, skin_id: str) -> None:
        if skin_id not in VALID_SKINS:
            skin_id = "default"
        if self.state.get("skin") == skin_id:
            self._schedule_tray_refresh(40)
            return
        self.state["skin"] = skin_id
        save_state(self.state)
        self.js(f"window.EriiAPI && window.EriiAPI.updateConfig({json.dumps(self.state, ensure_ascii=False)})")
        self._refresh_settings()
        self._schedule_tray_refresh(40)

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
        self.peeking = False
        self.state["docked"] = None
        tx = wx + ww - self.w - 28
        ty = wy + wh - self.h - 16
        self._pending_pos = None if self.use_layer_shell else (tx, ty, self.w, self.h)
        self.win.show_all()
        self._move_to(tx, ty)
        self.state["x"] = self.x
        self.state["y"] = self.y
        self._apply_input_region()
        save_state(self.state)
        self.js("window.EriiAPI && window.EriiAPI.setDocked(null)")
        self.js("window.EriiAPI && window.EriiAPI.action('happy')")
        self._schedule_tray_refresh()

    def toggle_hidden(self) -> None:
        self.hidden = not self.hidden
        if self.hidden:
            self.win.hide()
        else:
            dock = self.state.get("docked")
            if dock in ("left", "right"):
                self._pending_pos = None if self.use_layer_shell else (self.x, self.y, self.w, self.h)
            self.win.show_all()
            self._move_to(self.x, self.y)
            self._apply_input_region()
            if dock in ("left", "right"):
                self._schedule_dock_pin()
            self.js("window.EriiAPI && window.EriiAPI.action('happy')")
        self._schedule_tray_refresh()

    def open_settings(self) -> None:
        if self.settings_win is not None:
            self.settings_win.present()
            self._refresh_settings()
            return
        win = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
        win.set_title("上杉绘梨衣 · 设置与换装")
        win.set_default_size(580, 680)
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
        elif kind == "action":
            act = str(msg.get("action") or "")
            if re.fullmatch(r"[a-z0-9_]+", act):
                if self.hidden:
                    self.hidden = False
                    dock = self.state.get("docked")
                    if dock in ("left", "right"):
                        self._pending_pos = None if self.use_layer_shell else (self.x, self.y, self.w, self.h)
                    self.win.show_all()
                    self._move_to(self.x, self.y)
                    self._apply_input_region()
                    if dock in ("left", "right"):
                        self._schedule_dock_pin()
                    self._schedule_tray_refresh()
                self.js(f"window.EriiAPI && window.EriiAPI.action({json.dumps(act)})")
        elif kind == "patch" and isinstance(msg.get("patch"), dict):
            p = msg["patch"]
            if "skin" in p:
                sk = str(p["skin"])
                self.state["skin"] = sk if sk in VALID_SKINS else "default"
                self._schedule_tray_refresh(40)
            if "scale" in p:
                self._resize(float(p["scale"]), from_settings=True)
            if "always_on_top" in p:
                self._set_always_on_top(bool(p["always_on_top"]))
            if "autostart" in p:
                autostart_file = Path.home() / ".config" / "autostart" / "eriipet.desktop"
                if p["autostart"]:
                    autostart_file.parent.mkdir(parents=True, exist_ok=True)
                    self_bin = os.environ.get("ERIIPET_SELF", "").strip()
                    exec_cmd = f'"{self_bin}"' if (self_bin and Path(self_bin).exists()) else f'python3 "{APP_DIR / "main.py"}"'
                    data_home = Path(os.environ.get("XDG_DATA_HOME") or (Path.home() / ".local" / "share"))
                    installed_icon = data_home / "icons" / "hicolor" / "128x128" / "apps" / "eriipet.png"
                    icon_val = "eriipet" if installed_icon.exists() else str(APP_DIR / "icon.png")
                    autostart_file.write_text(
                        f"[Desktop Entry]\nType=Application\nName=上杉绘梨衣桌宠\nComment=EriiPet Desktop Pet\nExec={exec_cmd}\nIcon={icon_val}\nTerminal=false\nStartupNotify=false\n",
                        encoding="utf-8",
                    )
                elif autostart_file.exists():
                    autostart_file.unlink()
            for k, v in p.items():
                if k not in ("skin", "scale", "always_on_top", "autostart"):
                    self.state[k] = v
            if not self.state.get("edge_dock", True) and self.state.get("docked"):
                self._set_dock(None)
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
            self.indicator = ind
            self._refresh_tray_menu()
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
                    wa = get_work_area(self.x + self.w // 2, self.y + self.h // 2)
                    resp: dict[str, Any] = {
                        "ok": True,
                        "pid": os.getpid(),
                        "hidden": self.hidden,
                        "skin": self.state.get("skin", "default"),
                        "scale": self.state.get("scale", 1.0),
                        "docked": self.state.get("docked"),
                        "peeking": self.peeking,
                        "x": self.x,
                        "y": self.y,
                        "w": self.w,
                        "h": self.h,
                        "win_x": self._win_x,
                        "win_y": self._win_y,
                        "win_w": self._win_w,
                        "win_h": self._win_h,
                        "work_area": list(wa),
                        "scaled_hit_rects": [list(r) for r in self._scaled_hit_rects()],
                    }
                    if cmd == "toggle":
                        GLib.idle_add(self.toggle_hidden)
                    elif cmd == "show" or cmd == "front":
                        GLib.idle_add(self.bring_to_front)
                    elif cmd == "hide":
                        GLib.idle_add(lambda: (setattr(self, "hidden", True), self.win.hide(), False)[2])
                    elif cmd == "settings":
                        GLib.idle_add(self.open_settings)
                    elif cmd.startswith("skin:"):
                        sid = cmd.split(":", 1)[1].strip()
                        if sid in VALID_SKINS:
                            resp["skin"] = sid
                            GLib.idle_add(self._set_skin, sid)
                    elif cmd.startswith("scale:"):
                        try:
                            val = round(max(0.6, min(1.6, float(cmd.split(":", 1)[1].strip()))), 2)
                            resp["scale"] = val
                            GLib.idle_add(self._resize, val)
                        except Exception:
                            pass
                    elif cmd.startswith("dock:"):
                        d = cmd.split(":", 1)[1].strip()
                        side = d if d in ("left", "right") else None
                        resp["docked"] = side
                        GLib.idle_add(self._set_dock, side)
                    elif cmd.startswith("peek:"):
                        want = cmd.split(":", 1)[1].strip() in ("1", "true", "on")
                        resp["peeking"] = want
                        GLib.idle_add(self._set_peek, want)
                    elif cmd.startswith("action:"):
                        act = cmd.split(":", 1)[1].strip()
                        if re.fullmatch(r"[a-z0-9_]+", act):
                            GLib.idle_add(self.js, f"window.EriiAPI && window.EriiAPI.action({json.dumps(act)})")
                    elif cmd.startswith("feed:"):
                        fid = cmd.split(":", 1)[1].strip()
                        if re.fullmatch(r"[a-z0-9_]+", fid):
                            GLib.idle_add(self.js, f"window.EriiAPI && window.EriiAPI.feed({json.dumps(fid)})")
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
    argv = sys.argv[1:]
    args = set(argv)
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
    if "--settings" in args:
        res = send_ipc("settings")
        if res is not None:
            print(json.dumps(res, ensure_ascii=False))
            return
    if "--skin" in argv:
        idx = argv.index("--skin")
        if idx + 1 < len(argv):
            res = send_ipc(f"skin:{argv[idx + 1]}")
            if res is not None:
                print(json.dumps(res, ensure_ascii=False))
                return
    if "--action" in argv:
        idx = argv.index("--action")
        if idx + 1 < len(argv):
            res = send_ipc(f"action:{argv[idx + 1]}")
            if res is not None:
                print(json.dumps(res, ensure_ascii=False))
                return
    if "--feed" in argv:
        idx = argv.index("--feed")
        if idx + 1 < len(argv):
            res = send_ipc(f"feed:{argv[idx + 1]}")
            if res is not None:
                print(json.dumps(res, ensure_ascii=False))
                return
    if "--scale" in argv:
        idx = argv.index("--scale")
        if idx + 1 < len(argv):
            res = send_ipc(f"scale:{argv[idx + 1]}")
            if res is not None:
                print(json.dumps(res, ensure_ascii=False))
                return
    if "--dock" in argv:
        idx = argv.index("--dock")
        if idx + 1 < len(argv):
            res = send_ipc(f"dock:{argv[idx + 1]}")
            if res is not None:
                print(json.dumps(res, ensure_ascii=False))
                return
    if "--peek" in argv:
        idx = argv.index("--peek")
        if idx + 1 < len(argv):
            res = send_ipc(f"peek:{argv[idx + 1]}")
            if res is not None:
                print(json.dumps(res, ensure_ascii=False))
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
