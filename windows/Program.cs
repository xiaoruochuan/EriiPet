using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using Forms = System.Windows.Forms;
using WpfWebView2 = Microsoft.Web.WebView2.Wpf.WebView2;
using DrawingPoint = System.Drawing.Point;
using DrawingSize = System.Drawing.Size;

namespace EriiPet
{
    public class PetStats
    {
        public int pats { get; set; }
        public int pokes { get; set; }
        public int feeds { get; set; }
        public int games { get; set; }
        public int golden_eyes { get; set; }
        public int shakes { get; set; }
        public int forgiven { get; set; }
        public int minutes { get; set; }
        public string first_met { get; set; }
    }

    public class PetState
    {
        public int? x { get; set; }
        public int? y { get; set; }
        public string skin { get; set; } = "default";
        public double scale { get; set; } = 1.0;
        public double text_scale { get; set; } = 1.0;
        public string custom_name { get; set; } = "";
        public bool always_on_top { get; set; } = true;
        public bool sakura { get; set; } = true;
        public bool glow { get; set; } = true;
        public bool nameplate { get; set; } = false; // Default OFF per user request
        public bool power_save { get; set; } = false;
        public bool edge_dock { get; set; } = true;
        public bool auto_idle { get; set; } = true;
        public bool no_sleep { get; set; } = false;
        public bool shake_anger { get; set; } = true;
        public bool sit_remind { get; set; } = false;
        public int sit_every { get; set; } = 45;
        public bool water_remind { get; set; } = false;
        public int water_every { get; set; } = 60;
        public bool time_greet { get; set; } = true;
        public bool holiday_greet { get; set; } = true;
        public bool fullscreen_hide { get; set; } = true;
        public string hide_hotkey { get; set; } = "P"; // "P" | "H" | "off"
        public string docked { get; set; } = null;
        public PetStats stats { get; set; } = new PetStats();
    }

    public class Program
    {
        private static Mutex _singleInstance;

        [STAThread]
        public static void Main(string[] args)
        {
            bool createdNew;
            _singleInstance = new Mutex(true, "Global\\EriiPet_SingleInstance_Mutex", out createdNew);
            if (!createdNew) return;

            Forms.Application.EnableVisualStyles();
            var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
            var controller = new EriiController();
            controller.Start();
            app.Run();
        }
    }

    public sealed class EriiController
    {
        private const double BaseW = 320.0;
        private const double BaseH = 365.0;
        private const int HotkeyId = 0xE711;
        private const int WM_HOTKEY = 0x0312;
        private const uint MOD_ALT = 0x0001;
        private const uint MOD_CONTROL = 0x0002;
        private const string AutostartKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string AutostartName = "EriiPet";

        private readonly Dispatcher _ui = Dispatcher.CurrentDispatcher;
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();
        private readonly string _appDir;
        private readonly string _webDir;
        private readonly string _dataDir;
        private readonly string _statePath;

        private CoreWebView2Environment _env;
        private DirectHost _host;
        private Forms.NotifyIcon _tray;
        private Forms.ContextMenuStrip _openMenu;
        private Window _settingsWin;
        private WpfWebView2 _settingsWv;
        private Window _notebookWin;
        private WpfWebView2 _notebookWv;

        private PetState _state;
        private bool _ready;
        private bool _hidden;
        private bool _fullscreenHidden;
        private bool _dockPeeking;
        private DateTime? _dockEnterAt;
        private DateTime? _dockLeaveAt;
        private string _lastHitJson;
        private double _zoom = 1.0;

        public EriiController()
        {
            _appDir = AppDomain.CurrentDomain.BaseDirectory;
            _webDir = Path.Combine(_appDir, "web");
            _dataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "EriiPet"
            );
            _statePath = Path.Combine(_dataDir, "state.json");
            Directory.CreateDirectory(_dataDir);
            _state = LoadState();
        }

        public void Start()
        {
            _host = new DirectHost(true) { Topmost = _state.always_on_top };
            _host.MessageHook = (msg, wp) =>
            {
                if (msg == WM_HOTKEY && wp.ToInt32() == HotkeyId)
                {
                    _ui.BeginInvoke(new Action(ToggleHidden));
                    return true;
                }
                return false;
            };
            _host.HandleCreated += (_, __) =>
            {
                ResizeHost();
                RestorePosition();
                RegisterHideHotkey();
            };
            _host.DpiChanged += (_, __) => _ui.BeginInvoke(new Action(() =>
            {
                _lastHitJson = null;
                ResizeHost();
            }));
            _host.Load += async (_, __) => await InitWebAsync();
            _host.Show();

            SetupTray();

            Every(TimeSpan.FromMilliseconds(220), () => { _ = UpdateHitRectsAsync(); });
            Every(TimeSpan.FromMilliseconds(90), UpdateDockHover);
            Every(TimeSpan.FromMilliseconds(800), CheckFullscreen);
            Every(TimeSpan.FromMinutes(1), () =>
            {
                if (!_hidden)
                {
                    _state.stats.minutes += 1;
                    SaveState();
                    RefreshNotebook();
                }
            });
        }

        private void Every(TimeSpan interval, Action action)
        {
            var t = new DispatcherTimer { Interval = interval };
            t.Tick += (_, __) => { try { action(); } catch { } };
            t.Start();
        }

        private async Task InitWebAsync()
        {
            try
            {
                _env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(_dataDir, "webview2"));
                await _host.Web.EnsureCoreWebView2Async(_env);
                _host.Web.ZoomFactor = _state.scale;
                var core = _host.Web.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.SetVirtualHostNameToFolderMapping("eriipet.local", _webDir, CoreWebView2HostResourceAccessKind.Allow);
                core.WebMessageReceived += OnWebMessage;
                core.NavigationCompleted += (_, __) =>
                {
                    _ready = true;
                    _host.Web.ZoomFactor = _state.scale;
                    EvalJs($"window.EriiAPI && window.EriiAPI.init({_json.Serialize(BuildWebConfig())})");
                    if (!string.IsNullOrEmpty(_state.docked) && _state.edge_dock)
                    {
                        EvalJs($"window.EriiAPI && window.EriiAPI.setDocked({_json.Serialize(_state.docked)})");
                    }
                };
                core.Navigate("https://eriipet.local/index.html");
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "启动 WebView2 失败，请确保系统已安装 Microsoft Edge WebView2 Runtime。\n\n" + ex.Message,
                    "上杉绘梨衣 · EriiPet",
                    MessageBoxButton.OK,
                    MessageBoxImage.Warning
                );
                QuitNow();
            }
        }

        private Dictionary<string, object> BuildWebConfig()
        {
            var dict = _json.Deserialize<Dictionary<string, object>>(_json.Serialize(_state));
            dict["autostart"] = IsAutostartEnabled();
            return dict;
        }

        private void EvalJs(string code)
        {
            try
            {
                if (_host?.Web?.CoreWebView2 != null)
                    _ = _host.Web.CoreWebView2.ExecuteScriptAsync(code);
            }
            catch { }
        }

        private async Task UpdateHitRectsAsync()
        {
            if (_host == null || !_ready || (Forms.Control.MouseButtons & Forms.MouseButtons.Left) != 0) return;
            try
            {
                var raw = await _host.Web.CoreWebView2.ExecuteScriptAsync("window.EriiAPI ? JSON.stringify(window.EriiAPI.getHitRects()) : 'null'");
                if (raw == _lastHitJson || raw == "null" || string.IsNullOrEmpty(raw)) return;
                _lastHitJson = raw;
                var inner = _json.Deserialize<string>(raw);
                if (!( _json.DeserializeObject(inner) is object[] list)) return;
                var rects = new List<Rectangle>();
                int hostW = Math.Max(1, _host.Width);
                int hostH = Math.Max(1, _host.Height);
                var inv = System.Globalization.CultureInfo.InvariantCulture;
                foreach (var item in list)
                {
                    if (item is Dictionary<string, object> r)
                    {
                        int rx = Math.Max(0, Math.Min(hostW - 1, (int)Math.Floor(Convert.ToDouble(r["x"], inv) * _zoom)));
                        int ry = Math.Max(0, Math.Min(hostH - 1, (int)Math.Floor(Convert.ToDouble(r["y"], inv) * _zoom)));
                        int rw = Math.Max(1, Math.Min(hostW - rx, (int)Math.Ceiling(Convert.ToDouble(r["w"], inv) * _zoom)));
                        int rh = Math.Max(1, Math.Min(hostH - ry, (int)Math.Ceiling(Convert.ToDouble(r["h"], inv) * _zoom)));
                        if (_state.edge_dock && _state.docked == "left" && rx <= 8)
                        {
                            rw = Math.Min(hostW, rw + rx);
                            rx = 0;
                        }
                        else if (_state.edge_dock && _state.docked == "right" && (rx + rw) >= hostW - 8)
                        {
                            rw = Math.Max(1, hostW - rx);
                        }
                        rects.Add(new Rectangle(rx, ry, rw, rh));
                    }
                }
                _host.SetHitRects(rects);
            }
            catch { }
        }

        private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                var msg = _json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
                if (msg == null || !msg.ContainsKey("type")) return;
                var kind = Convert.ToString(msg["type"]);

                if (kind == "pointer")
                {
                    var p = Convert.ToString(msg["pointer"]);
                    if (p == "drag") _ui.BeginInvoke(new Action(Drag));
                    else if (p == "click") EvalJs("window.EriiAPI && window.EriiAPI.action('pat')");
                    else if (p == "dblclick") EvalJs("window.EriiAPI && window.EriiAPI.action('notebook')");
                    else if (p == "menu") _ui.BeginInvoke(new Action(ShowContextMenu));
                }
                else if (kind == "stat")
                {
                    var key = Convert.ToString(msg["key"]);
                    int delta = msg.ContainsKey("delta") ? Convert.ToInt32(msg["delta"]) : 1;
                    switch (key)
                    {
                        case "pats": _state.stats.pats += delta; break;
                        case "pokes": _state.stats.pokes += delta; break;
                        case "feeds": _state.stats.feeds += delta; break;
                        case "games": _state.stats.games += delta; break;
                        case "golden_eyes": _state.stats.golden_eyes += delta; break;
                        case "shakes": _state.stats.shakes += delta; break;
                        case "forgiven": _state.stats.forgiven += delta; break;
                    }
                    SaveState();
                    RefreshNotebook();
                }
                else if (kind == "open_notebook")
                {
                    _ui.BeginInvoke(new Action(OpenNotebook));
                }
                else if (kind == "open_settings")
                {
                    _ui.BeginInvoke(new Action(OpenSettings));
                }
            }
            catch { }
        }

        // ---- CrossPet-style native Win32 smooth drag + 4-stage shake detection ----
        private void Drag()
        {
            Undock();
            double turn = 18.0 * _host.DpiScale;
            bool shook = false;
            double swingX = _host.Left;
            int swingDir = 0;
            var swings = new List<DateTime>();
            var lastShake = DateTime.MinValue;

            EventHandler onMove = (_, __) =>
            {
                if (!_state.shake_anger) return;
                double x = _host.Left;
                if (swingDir == 0)
                {
                    if (Math.Abs(x - swingX) > turn) { swingDir = x > swingX ? 1 : -1; swingX = x; }
                }
                else if ((x - swingX) * swingDir > 0)
                {
                    swingX = x;
                }
                else if ((swingX - x) * swingDir > turn)
                {
                    swingDir = -swingDir;
                    swingX = x;
                    var now = DateTime.UtcNow;
                    swings.Add(now);
                    swings.RemoveAll(t => (now - t).TotalSeconds > 0.9);
                    if (swings.Count >= 2 && (now - lastShake).TotalSeconds > 0.35)
                    {
                        shook = true;
                        lastShake = now;
                        EvalJs("window.EriiAPI && window.EriiAPI.shaken()");
                    }
                }
            };

            _host.LocationChanged += onMove;
            try { _host.DragMove(); } catch { }
            _host.LocationChanged -= onMove;

            _state.x = _host.Left;
            _state.y = _host.Top;
            SaveState();
            if (!shook) CheckDock();
        }

        // ---- Edge-docking & hover-peek ----
        private void Undock()
        {
            if (string.IsNullOrEmpty(_state.docked)) return;
            _state.docked = null;
            _dockPeeking = false;
            SaveState();
            EvalJs("window.EriiAPI && window.EriiAPI.setDocked(null)");
        }

        private void CheckDock()
        {
            if (!_state.edge_dock || !_host.IsHandleCreated) return;
            var scr = Forms.Screen.FromHandle(_host.Handle);
            var wa = scr.WorkingArea;
            var others = Forms.Screen.AllScreens.Where(s => !s.Equals(scr)).Select(s => s.Bounds).ToList();
            bool HasNeighbor(bool left) => others.Any(o =>
                o.Top < _host.Bottom && o.Bottom > _host.Top &&
                (left ? Math.Abs(o.Right - scr.Bounds.Left) < 4 : Math.Abs(o.Left - scr.Bounds.Right) < 4));

            int mid = _host.Left + _host.Width / 2;
            double reach = _host.Width * 0.42;
            string side = null;
            if (mid - wa.Left < reach && !HasNeighbor(true)) side = "left";
            else if (wa.Right - mid < reach && !HasNeighbor(false)) side = "right";

            if (side != null)
            {
                _state.docked = side;
                _dockPeeking = false;
                _dockEnterAt = null;
                _dockLeaveAt = null;
                // Window sits FLUSH against screen edge; half-body edge sprite clings flush to border
                int nx = side == "left" ? wa.Left : wa.Right - _host.Width;
                int ny = Math.Max(wa.Top, Math.Min(wa.Bottom - _host.Height, _host.Top));
                _host.Location = new DrawingPoint(nx, ny);
                _state.x = nx;
                _state.y = ny;
                SaveState();
                EvalJs($"window.EriiAPI && window.EriiAPI.setDocked({_json.Serialize(side)})");
            }
        }

        private void UpdateDockHover()
        {
            if (string.IsNullOrEmpty(_state.docked) || !_host.IsHandleCreated || _hidden) return;
            if ((Forms.Control.MouseButtons & Forms.MouseButtons.Left) != 0) return;
            bool inside = _host.MouseOverHit;
            var now = DateTime.UtcNow;
            if (inside)
            {
                _dockLeaveAt = null;
                if (_dockPeeking) return;
                if (!_dockEnterAt.HasValue) _dockEnterAt = now;
                else if ((now - _dockEnterAt.Value).TotalMilliseconds > 150)
                {
                    _dockEnterAt = null;
                    _dockPeeking = true;
                    EvalJs("window.EriiAPI && window.EriiAPI.setPeek(true)");
                }
            }
            else
            {
                _dockEnterAt = null;
                if (!_dockPeeking) return;
                if (!_dockLeaveAt.HasValue) _dockLeaveAt = now;
                else if ((now - _dockLeaveAt.Value).TotalMilliseconds > 300)
                {
                    _dockLeaveAt = null;
                    _dockPeeking = false;
                    EvalJs("window.EriiAPI && window.EriiAPI.setPeek(false)");
                }
            }
        }

        // ---- Resize & Position ----
        private void ResizeHost()
        {
            if (_host == null || !_host.IsHandleCreated) return;
            double dpi = _host.DpiScale;
            _zoom = _state.scale * dpi;
            int oldW = _host.Width, oldH = _host.Height;
            int nw = (int)Math.Round(BaseW * _zoom);
            int nh = (int)Math.Round(BaseH * _zoom);
            if (_host.Left > -5000)
            {
                var wa = Forms.Screen.FromHandle(_host.Handle).WorkingArea;
                int nx, ny;
                if (_state.edge_dock && _state.docked == "left")
                {
                    nx = wa.Left;
                    ny = Math.Max(wa.Top, Math.Min(wa.Bottom - nh, _host.Top + (oldH - nh) / 2));
                }
                else if (_state.edge_dock && _state.docked == "right")
                {
                    nx = wa.Right - nw;
                    ny = Math.Max(wa.Top, Math.Min(wa.Bottom - nh, _host.Top + (oldH - nh) / 2));
                }
                else
                {
                    nx = Math.Max(wa.Left, Math.Min(wa.Right - nw, _host.Left + (oldW - nw) / 2));
                    ny = Math.Max(wa.Top, Math.Min(wa.Bottom - nh, _host.Top + (oldH - nh)));
                }
                _host.Bounds = new Rectangle(nx, ny, nw, nh);
                _state.x = nx;
                _state.y = ny;
                SaveState();
            }
            else
            {
                _host.Size = new DrawingSize(nw, nh);
            }
            if (_host.Web != null) _host.Web.ZoomFactor = _state.scale;
            _lastHitJson = null;
            if (_ready)
            {
                EvalJs($"window.EriiAPI && window.EriiAPI.setScale({_state.scale.ToString(System.Globalization.CultureInfo.InvariantCulture)})");
                _ = UpdateHitRectsAsync();
            }
        }

        private void RestorePosition()
        {
            var scr = (_state.x.HasValue && _state.y.HasValue)
                ? Forms.Screen.FromPoint(new DrawingPoint(_state.x.Value, _state.y.Value))
                : Forms.Screen.PrimaryScreen;
            var wa = scr.WorkingArea;
            if (!_state.edge_dock) _state.docked = null;
            int nx, ny;
            if (_state.edge_dock && (_state.docked == "left" || _state.docked == "right"))
            {
                int rawY = _state.y ?? (wa.Bottom - _host.Height - 12);
                nx = _state.docked == "left" ? wa.Left : wa.Right - _host.Width;
                ny = Math.Max(wa.Top, Math.Min(wa.Bottom - _host.Height, rawY));
            }
            else if (_state.x.HasValue && _state.y.HasValue)
            {
                nx = Math.Max(wa.Left, Math.Min(wa.Right - _host.Width, _state.x.Value));
                ny = Math.Max(wa.Top, Math.Min(wa.Bottom - _host.Height, _state.y.Value));
            }
            else
            {
                nx = wa.Right - _host.Width - 24;
                ny = wa.Bottom - _host.Height - 12;
            }
            _host.Location = new DrawingPoint(nx, ny);
            _state.x = nx;
            _state.y = ny;
        }

        private void Recenter()
        {
            _hidden = false;
            _fullscreenHidden = false;
            _state.docked = null;
            _dockPeeking = false;
            var wa = Forms.Screen.PrimaryScreen.WorkingArea;
            _host.ForcePassThrough = false;
            _host.SetVisible(true);
            _host.Location = new DrawingPoint(wa.Right - _host.Width - 24, wa.Bottom - _host.Height - 12);
            _state.x = _host.Left;
            _state.y = _host.Top;
            SaveState();
            EvalJs("window.EriiAPI && window.EriiAPI.setDocked(null)");
            EvalJs("window.EriiAPI && window.EriiAPI.action('happy')");
        }

        private void ToggleHidden()
        {
            _hidden = !_hidden;
            _host.ForcePassThrough = _hidden;
            _host.SetVisible(!_hidden);
            if (!_hidden) EvalJs("window.EriiAPI && window.EriiAPI.action('happy')");
        }

        // ---- Fullscreen auto-hide ----
        private void CheckFullscreen()
        {
            if (!_state.fullscreen_hide || _hidden || !_host.IsHandleCreated) return;
            IntPtr fg = GetForegroundWindow();
            if (fg == IntPtr.Zero || fg == _host.Handle) return;
            var scr = Forms.Screen.FromHandle(_host.Handle);
            if (!GetWindowRect(fg, out var r)) return;
            bool full = r.Left <= scr.Bounds.Left + 2 && r.Top <= scr.Bounds.Top + 2
                && r.Right >= scr.Bounds.Right - 2 && r.Bottom >= scr.Bounds.Bottom - 2;
            // Ignore desktop shell window
            if (full && IsDesktopWindow(fg)) full = false;
            if (full != _fullscreenHidden)
            {
                _fullscreenHidden = full;
                _host.ForcePassThrough = full;
                _host.SetVisible(!full);
            }
        }

        private static bool IsDesktopWindow(IntPtr h)
        {
            var sb = new System.Text.StringBuilder(64);
            GetClassName(h, sb, sb.Capacity);
            var cls = sb.ToString();
            return cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd";
        }

        // ---- Global Hotkey ----
        private void RegisterHideHotkey()
        {
            if (_host == null || !_host.IsHandleCreated) return;
            UnregisterHotKey(_host.Handle, HotkeyId);
            if (_state.hide_hotkey == "P")
                RegisterHotKey(_host.Handle, HotkeyId, MOD_CONTROL | MOD_ALT, (uint)'P');
            else if (_state.hide_hotkey == "H")
                RegisterHotKey(_host.Handle, HotkeyId, MOD_CONTROL | MOD_ALT, (uint)'H');
        }

        // ---- Context Menu & Tray ----
        private void ShowContextMenu()
        {
            _openMenu?.Close();
            var menu = new Forms.ContextMenuStrip();
            FillMenu(menu);
            var watch = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(50) };
            watch.Tick += (_, __) =>
            {
                if (Forms.Control.MouseButtons != Forms.MouseButtons.None && !MenuCovers(menu, Forms.Cursor.Position))
                    menu.Close();
            };
            menu.Opened += (_, __) => watch.Start();
            menu.Closed += (_, __) => { watch.Stop(); if (_openMenu == menu) _openMenu = null; };
            _openMenu = menu;
            menu.Show(Forms.Cursor.Position);
        }

        private static bool MenuCovers(Forms.ToolStripDropDown menu, DrawingPoint pt)
        {
            if (menu.Visible && menu.Bounds.Contains(pt)) return true;
            foreach (Forms.ToolStripItem item in menu.Items)
            {
                if (item is Forms.ToolStripDropDownItem dd && dd.HasDropDownItems && MenuCovers(dd.DropDown, pt))
                    return true;
            }
            return false;
        }

        private void FillMenu(Forms.ContextMenuStrip menu)
        {
            menu.Items.Clear();
            menu.Items.Add("摸摸头", null, (_, __) => EvalJs("window.EriiAPI.action('pat')"));
            menu.Items.Add("戳一下", null, (_, __) => EvalJs("window.EriiAPI.action('poke')"));

            var feed = new Forms.ToolStripMenuItem("投喂零食");
            feed.DropDownItems.Add("章鱼烧", null, (_, __) => EvalJs("window.EriiAPI.feed('takoyaki')"));
            feed.DropDownItems.Add("草莓大福", null, (_, __) => EvalJs("window.EriiAPI.feed('daifuku')"));
            feed.DropDownItems.Add("热牛奶", null, (_, __) => EvalJs("window.EriiAPI.feed('milk')"));
            menu.Items.Add(feed);

            var skinMenu = new Forms.ToolStripMenuItem("换皮肤");
            var curSkin = string.IsNullOrEmpty(_state.skin) ? "default" : _state.skin;
            foreach (var sk in new[] {
                new[] { "default", "原版 · 红白巫女" },
                new[] { "xiyue", "汐月神枢" },
                new[] { "summer", "夏日小黄鸭海盗" }
            })
            {
                var sid = sk[0];
                var si = new Forms.ToolStripMenuItem(sk[1]) { Checked = (curSkin == sid) };
                si.Click += (_, __) => ApplySettingsPatch(new Dictionary<string, object> { ["skin"] = sid });
                skinMenu.DropDownItems.Add(si);
            }
            menu.Items.Add(skinMenu);

            var play = new Forms.ToolStripMenuItem("陪绘梨衣玩");
            if (curSkin == "xiyue")
            {
                play.DropDownItems.Add("✦ 敕月审判", null, (_, __) => EvalJs("window.EriiAPI.action('xiyue_dragon')"));
                play.DropDownItems.Add("胧月蝶舞", null, (_, __) => EvalJs("window.EriiAPI.action('xiyue_butterfly')"));
                play.DropDownItems.Add("胧月轻眠", null, (_, __) => EvalJs("window.EriiAPI.action('sleep')"));
            }
            else if (curSkin == "summer")
            {
                play.DropDownItems.Add("水枪滋水！", null, (_, __) => EvalJs("window.EriiAPI.action('summer_watergun')"));
                play.DropDownItems.Add("泳圈漂浮", null, (_, __) => EvalJs("window.EriiAPI.action('summer_float')"));
                play.DropDownItems.Add("泳圈午睡", null, (_, __) => EvalJs("window.EriiAPI.action('sleep')"));
            }
            else
            {
                play.DropDownItems.Add("打 Switch 游戏机", null, (_, __) => EvalJs("window.EriiAPI.action('gaming')"));
                play.DropDownItems.Add("抱小黄鸭", null, (_, __) => EvalJs("window.EriiAPI.action('ducky')"));
                play.DropDownItems.Add("看樱花飘落", null, (_, __) => EvalJs("window.EriiAPI.action('sakura')"));
                play.DropDownItems.Add("举小本子写字", null, (_, __) => EvalJs("window.EriiAPI.action('notebook')"));
                play.DropDownItems.Add("抱着小黄鸭小睡", null, (_, __) => EvalJs("window.EriiAPI.action('sleep')"));
            }
            menu.Items.Add(play);

            menu.Items.Add("黄金瞳彩蛋（言灵·审判）", null, (_, __) => EvalJs("window.EriiAPI.action('golden_eyes')"));
            menu.Items.Add("绘梨衣的小本子…", null, (_, __) => OpenNotebook());
            menu.Items.Add(new Forms.ToolStripSeparator());

            var sizeMenu = new Forms.ToolStripMenuItem("快速缩放");
            foreach (var sc in new[] { 0.7, 0.85, 1.0, 1.2, 1.4, 1.6 })
            {
                var si = new Forms.ToolStripMenuItem($"{(int)Math.Round(sc * 100)}%") { Checked = Math.Abs(_state.scale - sc) < 0.04 };
                var val = sc;
                si.Click += (_, __) => ApplySettingsPatch(new Dictionary<string, object> { ["scale"] = val });
                sizeMenu.DropDownItems.Add(si);
            }
            menu.Items.Add(sizeMenu);

            menu.Items.Add("设置 / 换装…", null, (_, __) => OpenSettings());
            menu.Items.Add("重置到右下角", null, (_, __) => Recenter());
            menu.Items.Add(_hidden ? "叫她出来" : "暂时隐藏", null, (_, __) => ToggleHidden());
            menu.Items.Add(new Forms.ToolStripSeparator());
            menu.Items.Add("退出（挥手道别）", null, (_, __) => GracefulQuit());
        }

        private void SetupTray()
        {
            _tray = new Forms.NotifyIcon { Text = "上杉绘梨衣 · EriiPet", Visible = true };
            var ico = Path.Combine(_appDir, "icon.ico");
            try { _tray.Icon = File.Exists(ico) ? new Icon(ico) : SystemIcons.Application; }
            catch { _tray.Icon = SystemIcons.Application; }
            var trayMenu = new Forms.ContextMenuStrip();
            trayMenu.Opening += (_, e) => { FillMenu(trayMenu); e.Cancel = false; };
            _tray.ContextMenuStrip = trayMenu;
            _tray.DoubleClick += (_, __) => _ui.BeginInvoke(new Action(Recenter));
        }

        // ---- Full Settings Window (CrossPet-grade!) ----
        private async void OpenSettings()
        {
            if (_settingsWin != null)
            {
                _settingsWin.Activate();
                RefreshSettings();
                return;
            }
            _settingsWin = new Window
            {
                Title = "上杉绘梨衣 · 设置与换装",
                Width = 580,
                Height = 680,
                MinWidth = 480,
                MinHeight = 540,
                WindowStartupLocation = WindowStartupLocation.CenterScreen
            };
            _settingsWv = new WpfWebView2();
            _settingsWin.Content = _settingsWv;
            _settingsWin.Closed += (_, __) => { _settingsWin = null; _settingsWv = null; };
            _settingsWin.Show();

            try
            {
                if (_env == null)
                    _env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(_dataDir, "webview2"));
                await _settingsWv.EnsureCoreWebView2Async(_env);
                var core = _settingsWv.CoreWebView2;
                core.Settings.AreDevToolsEnabled = false;
                core.SetVirtualHostNameToFolderMapping("eriipet.local", _webDir, CoreWebView2HostResourceAccessKind.Allow);
                core.WebMessageReceived += (_, ev) =>
                {
                    try
                    {
                        var m = _json.Deserialize<Dictionary<string, object>>(ev.WebMessageAsJson);
                        if (m == null) return;
                        var kind = m.ContainsKey("type") ? Convert.ToString(m["type"]) : "";
                        if (kind == "patch" && m.ContainsKey("patch") && m["patch"] is Dictionary<string, object> patch)
                            _ui.BeginInvoke(new Action(() => ApplySettingsPatch(patch, true)));
                        else if (kind == "action" && m.ContainsKey("action"))
                        {
                            var act = Convert.ToString(m["action"]) ?? "";
                            if (act.Length > 0 && act.All(c => (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_'))
                            {
                                _ui.BeginInvoke(new Action(() =>
                                {
                                    if (_hidden)
                                    {
                                        _hidden = false;
                                        _fullscreenHidden = false;
                                        _host.ForcePassThrough = false;
                                        _host.SetVisible(true);
                                    }
                                    EvalJs($"window.EriiAPI && window.EriiAPI.action({_json.Serialize(act)})");
                                }));
                            }
                        }
                        else if (kind == "recenter")
                            _ui.BeginInvoke(new Action(Recenter));
                        else if (kind == "open_notebook")
                            _ui.BeginInvoke(new Action(OpenNotebook));
                    }
                    catch { }
                };
                core.NavigationCompleted += (_, __) => RefreshSettings();
                core.Navigate("https://eriipet.local/settings.html");
            }
            catch { }
        }

        private void RefreshSettings()
        {
            try
            {
                if (_settingsWv?.CoreWebView2 != null)
                    _ = _settingsWv.CoreWebView2.ExecuteScriptAsync($"window.renderSettings && window.renderSettings({_json.Serialize(BuildWebConfig())})");
            }
            catch { }
        }

        private void ApplySettingsPatch(Dictionary<string, object> p, bool fromSettings = false)
        {
            bool needResize = false;
            bool needHotkey = false;
            bool skinChanged = false;
            var inv = System.Globalization.CultureInfo.InvariantCulture;
            if (p.TryGetValue("skin", out var vSkin))
            {
                var sk = Convert.ToString(vSkin) ?? "default";
                if (sk != "default" && sk != "xiyue" && sk != "summer") sk = "default";
                if (_state.skin != sk) { _state.skin = sk; skinChanged = true; }
            }
            if (p.TryGetValue("scale", out var vScale)) { _state.scale = Math.Max(0.6, Math.Min(1.6, Convert.ToDouble(vScale, inv))); needResize = true; }
            if (p.TryGetValue("text_scale", out var vTxt)) _state.text_scale = Math.Max(0.7, Math.Min(1.5, Convert.ToDouble(vTxt, inv)));
            if (p.TryGetValue("custom_name", out var vName)) _state.custom_name = Convert.ToString(vName) ?? "";
            if (p.TryGetValue("always_on_top", out var vTop)) { _state.always_on_top = Convert.ToBoolean(vTop); _host.Topmost = _state.always_on_top; }
            if (p.TryGetValue("sakura", out var vSak)) _state.sakura = Convert.ToBoolean(vSak);
            if (p.TryGetValue("glow", out var vGlow)) _state.glow = Convert.ToBoolean(vGlow);
            if (p.TryGetValue("nameplate", out var vNp)) _state.nameplate = Convert.ToBoolean(vNp);
            if (p.TryGetValue("power_save", out var vPs)) _state.power_save = Convert.ToBoolean(vPs);
            if (p.TryGetValue("edge_dock", out var vEd)) { _state.edge_dock = Convert.ToBoolean(vEd); if (!_state.edge_dock) Undock(); }
            if (p.TryGetValue("auto_idle", out var vAi)) _state.auto_idle = Convert.ToBoolean(vAi);
            if (p.TryGetValue("no_sleep", out var vNs)) _state.no_sleep = Convert.ToBoolean(vNs);
            if (p.TryGetValue("shake_anger", out var vSa)) _state.shake_anger = Convert.ToBoolean(vSa);
            if (p.TryGetValue("sit_remind", out var vSr)) _state.sit_remind = Convert.ToBoolean(vSr);
            if (p.TryGetValue("sit_every", out var vSe)) _state.sit_every = Convert.ToInt32(vSe);
            if (p.TryGetValue("water_remind", out var vWr)) _state.water_remind = Convert.ToBoolean(vWr);
            if (p.TryGetValue("water_every", out var vWe)) _state.water_every = Convert.ToInt32(vWe);
            if (p.TryGetValue("time_greet", out var vTg)) _state.time_greet = Convert.ToBoolean(vTg);
            if (p.TryGetValue("holiday_greet", out var vHg)) _state.holiday_greet = Convert.ToBoolean(vHg);
            if (p.TryGetValue("fullscreen_hide", out var vFh)) _state.fullscreen_hide = Convert.ToBoolean(vFh);
            if (p.TryGetValue("hide_hotkey", out var vHk)) { _state.hide_hotkey = Convert.ToString(vHk) ?? "P"; needHotkey = true; }
            if (p.TryGetValue("autostart", out var vAs)) SetAutostart(Convert.ToBoolean(vAs));

            SaveState();
            if (needResize) ResizeHost();
            if (needHotkey) RegisterHideHotkey();
            if (skinChanged || (needResize && !fromSettings)) RefreshSettings();
            EvalJs($"window.EriiAPI && window.EriiAPI.updateConfig({_json.Serialize(BuildWebConfig())})");
        }

        // ---- Notebook Window ----
        private async void OpenNotebook()
        {
            if (_notebookWin != null)
            {
                _notebookWin.Activate();
                RefreshNotebook();
                return;
            }
            _notebookWin = new Window
            {
                Title = "绘梨衣的小本子 · 互动日记",
                Width = 540,
                Height = 640,
                MinWidth = 460,
                MinHeight = 520,
                WindowStartupLocation = WindowStartupLocation.CenterScreen
            };
            _notebookWv = new WpfWebView2();
            _notebookWin.Content = _notebookWv;
            _notebookWin.Closed += (_, __) => { _notebookWin = null; _notebookWv = null; };
            _notebookWin.Show();

            try
            {
                if (_env == null)
                    _env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(_dataDir, "webview2"));
                await _notebookWv.EnsureCoreWebView2Async(_env);
                var core = _notebookWv.CoreWebView2;
                core.Settings.AreDevToolsEnabled = false;
                core.SetVirtualHostNameToFolderMapping("eriipet.local", _webDir, CoreWebView2HostResourceAccessKind.Allow);
                core.NavigationCompleted += (_, __) => RefreshNotebook();
                core.Navigate("https://eriipet.local/notebook.html");
            }
            catch { }
        }

        private void RefreshNotebook()
        {
            try
            {
                if (_notebookWv?.CoreWebView2 != null)
                    _ = _notebookWv.CoreWebView2.ExecuteScriptAsync($"window.renderDiary && window.renderDiary({_json.Serialize(_state.stats)})");
            }
            catch { }
        }

        // ---- Autostart Registry ----
        private static bool IsAutostartEnabled()
        {
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(AutostartKey, false))
                    return k?.GetValue(AutostartName) != null;
            }
            catch { return false; }
        }

        private static void SetAutostart(bool on)
        {
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(AutostartKey, true))
                {
                    if (k == null) return;
                    if (on)
                    {
                        var exe = System.Diagnostics.Process.GetCurrentProcess().MainModule?.FileName;
                        if (!string.IsNullOrEmpty(exe)) k.SetValue(AutostartName, $"\"{exe}\"");
                    }
                    else
                    {
                        k.DeleteValue(AutostartName, false);
                    }
                }
            }
            catch { }
        }

        // ---- Quit & Persistence ----
        private void GracefulQuit()
        {
            EvalJs("window.EriiAPI && window.EriiAPI.farewell()");
            var t = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(1350) };
            t.Tick += (_, __) => { t.Stop(); QuitNow(); };
            t.Start();
        }

        private void QuitNow()
        {
            SaveState();
            if (_host != null && _host.IsHandleCreated) UnregisterHotKey(_host.Handle, HotkeyId);
            if (_tray != null) { _tray.Visible = false; _tray.Dispose(); _tray = null; }
            _host?.Close();
            Application.Current?.Shutdown();
        }

        private PetState LoadState()
        {
            var st = new PetState();
            if (File.Exists(_statePath))
            {
                try
                {
                    var loaded = _json.Deserialize<PetState>(File.ReadAllText(_statePath));
                    if (loaded != null) st = loaded;
                }
                catch { }
            }
            if (st.skin != "default" && st.skin != "xiyue" && st.skin != "summer") st.skin = "default";
            if (st.scale < 0.6 || st.scale > 1.6 || double.IsNaN(st.scale)) st.scale = 1.0;
            if (!st.edge_dock) st.docked = null;
            if (st.stats == null) st.stats = new PetStats();
            if (string.IsNullOrEmpty(st.stats.first_met))
                st.stats.first_met = DateTime.Now.ToString("yyyy-MM-dd");
            return st;
        }

        private void SaveState()
        {
            try
            {
                Directory.CreateDirectory(_dataDir);
                File.WriteAllText(_statePath, _json.Serialize(_state));
            }
            catch { }
        }

        [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint vk);
        [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr h, int id);
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr h, out DirectHost.RECT r);
        [DllImport("user32.dll", CharSet = CharSet.Auto)] private static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int max);
    }
}
