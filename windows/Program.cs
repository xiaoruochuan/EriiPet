using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Forms = System.Windows.Forms;

namespace EriiPet
{
    public class PetStats
    {
        public int pats { get; set; }
        public int pokes { get; set; }
        public int feeds { get; set; }
        public int games { get; set; }
        public int golden_eyes { get; set; }
        public int minutes { get; set; }
        public string first_met { get; set; }
    }

    public class PetState
    {
        public double? x { get; set; }
        public double? y { get; set; }
        public double scale { get; set; } = 1.0;
        public bool always_on_top { get; set; } = true;
        public bool sakura { get; set; } = true;
        public bool glow { get; set; } = true;
        public bool nameplate { get; set; } = true;
        public bool auto_idle { get; set; } = true;
        public bool no_sleep { get; set; } = false;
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
            if (!createdNew)
            {
                return;
            }

            var app = new Application();
            app.ShutdownMode = ShutdownMode.OnExplicitShutdown;
            var host = new EriiWindow();
            host.Show();
            app.Run();
        }
    }

    public class EriiWindow : Window
    {
        private const double BaseW = 340.0;
        private const double BaseH = 380.0;
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TRANSPARENT = 0x00000020;
        private const int WS_EX_TOOLWINDOW = 0x00000080;

        [DllImport("user32.dll")]
        private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll")]
        private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        private readonly string _appDir;
        private readonly string _webDir;
        private readonly string _dataDir;
        private readonly string _statePath;
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();

        private PetState _state;
        private WebView2 _wv;
        private Forms.NotifyIcon _tray;
        private Window _notebookWin;
        private WebView2 _notebookWv;
        private DispatcherTimer _yieldTimer;
        private DispatcherTimer _minuteTimer;

        private bool _hidden;
        private bool _yielding;
        private bool _peeking;
        private double _dragOriginLeft;
        private double _dragOriginTop;

        public EriiWindow()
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

            Title = "上杉绘梨衣 · EriiPet";
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = System.Windows.Media.Brushes.Transparent;
            ResizeMode = ResizeMode.NoResize;
            ShowInTaskbar = false;
            Topmost = _state.always_on_top;

            Width = BaseW * _state.scale;
            Height = BaseH * _state.scale;

            var wa = SystemParameters.WorkArea;
            if (_state.x.HasValue && _state.y.HasValue)
            {
                Left = _state.x.Value;
                Top = _state.y.Value;
            }
            else
            {
                Left = wa.Right - Width - 28;
                Top = wa.Bottom - Height - 16;
            }

            _wv = new WebView2();
            _wv.DefaultBackgroundColor = System.Drawing.Color.Transparent;
            Content = _wv;

            Loaded += async (_, __) =>
            {
                ApplyToolWindowStyle();
                await InitWebViewAsync();
            };

            SetupTray();

            _yieldTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(120) };
            _yieldTimer.Tick += (_, __) => PollModifierYield();
            _yieldTimer.Start();

            _minuteTimer = new DispatcherTimer { Interval = TimeSpan.FromMinutes(1) };
            _minuteTimer.Tick += (_, __) =>
            {
                if (!_hidden)
                {
                    _state.stats.minutes += 1;
                    SaveState();
                    RefreshNotebook();
                }
            };
            _minuteTimer.Start();
        }

        private void ApplyToolWindowStyle()
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            int ex = GetWindowLong(hwnd, GWL_EXSTYLE);
            SetWindowLong(hwnd, GWL_EXSTYLE, ex | WS_EX_TOOLWINDOW);
        }

        private void SetClickThrough(bool enable)
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            int ex = GetWindowLong(hwnd, GWL_EXSTYLE);
            if (enable)
                SetWindowLong(hwnd, GWL_EXSTYLE, ex | WS_EX_TRANSPARENT);
            else
                SetWindowLong(hwnd, GWL_EXSTYLE, ex & ~WS_EX_TRANSPARENT);
        }

        private void PollModifierYield()
        {
            if (_hidden) return;
            var pos = Forms.Control.MousePosition;
            var source = PresentationSource.FromVisual(this);
            double dpiX = source?.CompositionTarget?.TransformToDevice.M11 ?? 1.0;
            double dpiY = source?.CompositionTarget?.TransformToDevice.M22 ?? 1.0;
            double mx = pos.X / dpiX;
            double my = pos.Y / dpiY;

            bool over = mx >= Left && mx <= Left + Width && my >= Top && my <= Top + Height;
            bool ctrl = (GetAsyncKeyState(0x11) & 0x8000) != 0; // VK_CONTROL
            bool alt = (GetAsyncKeyState(0x12) & 0x8000) != 0;  // VK_MENU
            bool wantYield = over && (ctrl || alt);

            if (wantYield != _yielding)
            {
                _yielding = wantYield;
                Opacity = wantYield ? 0.28 : 1.0;
                SetClickThrough(wantYield);
            }
        }

        private async Task InitWebViewAsync()
        {
            try
            {
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(_dataDir, "webview2"));
                await _wv.EnsureCoreWebView2Async(env);
                _wv.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                _wv.CoreWebView2.Settings.AreDevToolsEnabled = false;
                _wv.CoreWebView2.Settings.IsStatusBarEnabled = false;
                _wv.CoreWebView2.SetVirtualHostNameToFolderMapping(
                    "eriipet.local",
                    _webDir,
                    CoreWebView2HostResourceAccessKind.Allow
                );
                _wv.CoreWebView2.WebMessageReceived += OnWebMessage;
                _wv.CoreWebView2.NavigationCompleted += (_, __) =>
                {
                    EvalJs($"window.EriiAPI && window.EriiAPI.init({_json.Serialize(_state)})");
                };
                _wv.CoreWebView2.Navigate("https://eriipet.local/index.html");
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

        private void EvalJs(string code)
        {
            try
            {
                if (_wv?.CoreWebView2 != null)
                {
                    _ = _wv.CoreWebView2.ExecuteScriptAsync(code);
                }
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

                if (kind == "drag_start")
                {
                    _dragOriginLeft = Left;
                    _dragOriginTop = Top;
                    if (!string.IsNullOrEmpty(_state.docked))
                    {
                        _state.docked = null;
                        EvalJs("window.EriiAPI && window.EriiAPI.setDocked(null)");
                    }
                }
                else if (kind == "drag_move")
                {
                    var source = PresentationSource.FromVisual(this);
                    double dpiX = source?.CompositionTarget?.TransformToDevice.M11 ?? 1.0;
                    double dpiY = source?.CompositionTarget?.TransformToDevice.M22 ?? 1.0;
                    double dx = Convert.ToDouble(msg["dx"]) / dpiX;
                    double dy = Convert.ToDouble(msg["dy"]) / dpiY;
                    Left = _dragOriginLeft + dx;
                    Top = _dragOriginTop + dy;
                }
                else if (kind == "drag_end")
                {
                    bool dragged = msg.ContainsKey("dragged") && Convert.ToBoolean(msg["dragged"]);
                    if (dragged)
                    {
                        var wa = SystemParameters.WorkArea;
                        string dock = null;
                        if (Left <= wa.Left + 18)
                        {
                            dock = "left";
                            Left = wa.Left - Width * 0.36;
                            Top = Math.Max(wa.Top, Math.Min(wa.Bottom - Height, Top));
                        }
                        else if (Left + Width >= wa.Right - 18)
                        {
                            dock = "right";
                            Left = wa.Right - Width * 0.64;
                            Top = Math.Max(wa.Top, Math.Min(wa.Bottom - Height, Top));
                        }
                        _state.docked = dock;
                        _state.x = Left;
                        _state.y = Top;
                        SaveState();
                        EvalJs($"window.EriiAPI && window.EriiAPI.setDocked({_json.Serialize(dock)})");
                    }
                }
                else if (kind == "hover")
                {
                    bool over = msg.ContainsKey("over") && Convert.ToBoolean(msg["over"]);
                    var wa = SystemParameters.WorkArea;
                    if (_state.docked == "left")
                    {
                        _peeking = over;
                        Left = over ? wa.Left - Width * 0.10 : wa.Left - Width * 0.36;
                        EvalJs($"window.EriiAPI && window.EriiAPI.setPeek({(over ? "true" : "false")})");
                    }
                    else if (_state.docked == "right")
                    {
                        _peeking = over;
                        Left = over ? wa.Right - Width * 0.90 : wa.Right - Width * 0.64;
                        EvalJs($"window.EriiAPI && window.EriiAPI.setPeek({(over ? "true" : "false")})");
                    }
                }
                else if (kind == "context_menu")
                {
                    var menu = BuildContextMenu();
                    menu.Show(Forms.Control.MousePosition);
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
                    }
                    SaveState();
                    RefreshNotebook();
                }
                else if (kind == "open_notebook")
                {
                    OpenNotebook();
                }
            }
            catch { }
        }

        private Forms.ContextMenuStrip BuildContextMenu()
        {
            var menu = new Forms.ContextMenuStrip();
            menu.Items.Add("摸摸头", null, (_, __) => EvalJs("window.EriiAPI.action('pat')"));
            menu.Items.Add("戳一下", null, (_, __) => EvalJs("window.EriiAPI.action('poke')"));

            var feed = new Forms.ToolStripMenuItem("投喂零食");
            feed.DropDownItems.Add("章鱼烧", null, (_, __) => EvalJs("window.EriiAPI.feed('takoyaki')"));
            feed.DropDownItems.Add("草莓大福", null, (_, __) => EvalJs("window.EriiAPI.feed('daifuku')"));
            feed.DropDownItems.Add("热牛奶", null, (_, __) => EvalJs("window.EriiAPI.feed('milk')"));
            feed.DropDownItems.Add("樱花棉花糖", null, (_, __) => EvalJs("window.EriiAPI.feed('cotton_candy')"));
            menu.Items.Add(feed);

            var play = new Forms.ToolStripMenuItem("陪绘梨衣玩");
            play.DropDownItems.Add("打 Switch 游戏机", null, (_, __) => EvalJs("window.EriiAPI.action('gaming')"));
            play.DropDownItems.Add("抱小黄鸭", null, (_, __) => EvalJs("window.EriiAPI.action('ducky')"));
            play.DropDownItems.Add("看樱花飘落", null, (_, __) => EvalJs("window.EriiAPI.action('sakura')"));
            play.DropDownItems.Add("举小本子写字", null, (_, __) => EvalJs("window.EriiAPI.action('notebook')"));
            play.DropDownItems.Add("抱着小黄鸭小睡", null, (_, __) => EvalJs("window.EriiAPI.action('sleep')"));
            menu.Items.Add(play);

            menu.Items.Add("黄金瞳彩蛋（言灵·审判）", null, (_, __) => EvalJs("window.EriiAPI.action('golden_eyes')"));
            menu.Items.Add("绘梨衣的小本子（互动日记）", null, (_, __) => OpenNotebook());
            menu.Items.Add(new Forms.ToolStripSeparator());

            var appear = new Forms.ToolStripMenuItem("外观与特效");
            foreach (var sc in new[] { 0.7, 0.85, 1.0, 1.2, 1.4 })
            {
                var si = new Forms.ToolStripMenuItem($"大小 {(int)(sc * 100)}%") { Checked = Math.Abs(_state.scale - sc) < 0.04 };
                var val = sc;
                si.Click += (_, __) => ResizePet(val);
                appear.DropDownItems.Add(si);
            }
            appear.DropDownItems.Add(new Forms.ToolStripSeparator());

            void AddToggle(string label, bool cur, Action<bool> setter)
            {
                var ti = new Forms.ToolStripMenuItem(label) { Checked = cur, CheckOnClick = true };
                ti.Click += (_, __) =>
                {
                    setter(ti.Checked);
                    SaveState();
                    EvalJs($"window.EriiAPI && window.EriiAPI.updateConfig({_json.Serialize(_state)})");
                };
                appear.DropDownItems.Add(ti);
            }

            AddToggle("樱花飘落特效", _state.sakura, v => _state.sakura = v);
            AddToggle("柔和樱色光晕", _state.glow, v => _state.glow = v);
            AddToggle("显示名牌与好感", _state.nameplate, v => _state.nameplate = v);
            AddToggle("自主玩耍 / 卖萌", _state.auto_idle, v => _state.auto_idle = v);
            AddToggle("不要睡着", _state.no_sleep, v => _state.no_sleep = v);
            menu.Items.Add(appear);

            var topItem = new Forms.ToolStripMenuItem("始终置顶") { Checked = _state.always_on_top, CheckOnClick = true };
            topItem.Click += (_, __) =>
            {
                _state.always_on_top = topItem.Checked;
                Topmost = _state.always_on_top;
                SaveState();
            };
            menu.Items.Add(topItem);

            menu.Items.Add("重置到右下角", null, (_, __) => BringToFrontReset());
            menu.Items.Add(_hidden ? "叫她出来" : "暂时隐藏", null, (_, __) => ToggleHidden());
            menu.Items.Add(new Forms.ToolStripSeparator());
            menu.Items.Add("退出（挥手道别）", null, (_, __) => GracefulQuit());

            return menu;
        }

        private void ResizePet(double scale)
        {
            double oldW = Width, oldH = Height;
            _state.scale = Math.Max(0.65, Math.Min(1.5, scale));
            Width = BaseW * _state.scale;
            Height = BaseH * _state.scale;
            Left += (oldW - Width) / 2.0;
            Top += oldH - Height;
            _state.x = Left;
            _state.y = Top;
            SaveState();
            EvalJs($"window.EriiAPI && window.EriiAPI.setScale({_state.scale})");
        }

        private void BringToFrontReset()
        {
            var wa = SystemParameters.WorkArea;
            _hidden = false;
            _state.docked = null;
            Show();
            Left = wa.Right - Width - 28;
            Top = wa.Bottom - Height - 16;
            _state.x = Left;
            _state.y = Top;
            SaveState();
            EvalJs("window.EriiAPI && window.EriiAPI.setDocked(null)");
            EvalJs("window.EriiAPI && window.EriiAPI.action('happy')");
        }

        private void ToggleHidden()
        {
            _hidden = !_hidden;
            if (_hidden) Hide();
            else
            {
                Show();
                EvalJs("window.EriiAPI && window.EriiAPI.action('happy')");
            }
        }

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
                WindowStartupLocation = WindowStartupLocation.CenterScreen
            };
            _notebookWv = new WebView2();
            _notebookWin.Content = _notebookWv;
            _notebookWin.Closed += (_, __) => { _notebookWin = null; _notebookWv = null; };
            _notebookWin.Show();

            try
            {
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(_dataDir, "webview2"));
                await _notebookWv.EnsureCoreWebView2Async(env);
                _notebookWv.CoreWebView2.SetVirtualHostNameToFolderMapping(
                    "eriipet.local",
                    _webDir,
                    CoreWebView2HostResourceAccessKind.Allow
                );
                _notebookWv.CoreWebView2.NavigationCompleted += (_, __) => RefreshNotebook();
                _notebookWv.CoreWebView2.Navigate("https://eriipet.local/notebook.html");
            }
            catch { }
        }

        private void RefreshNotebook()
        {
            try
            {
                if (_notebookWv?.CoreWebView2 != null)
                {
                    _ = _notebookWv.CoreWebView2.ExecuteScriptAsync(
                        $"window.renderDiary && window.renderDiary({_json.Serialize(_state.stats)})"
                    );
                }
            }
            catch { }
        }

        private void SetupTray()
        {
            _tray = new Forms.NotifyIcon
            {
                Text = "上杉绘梨衣 · EriiPet",
                Visible = true
            };
            var icoPath = Path.Combine(_appDir, "icon.ico");
            if (File.Exists(icoPath))
            {
                _tray.Icon = new Icon(icoPath);
            }
            else
            {
                _tray.Icon = SystemIcons.Application;
            }
            _tray.DoubleClick += (_, __) => Dispatcher.Invoke(BringToFrontReset);
            _tray.MouseUp += (_, e) =>
            {
                if (e.Button == Forms.MouseButtons.Right)
                {
                    Dispatcher.Invoke(() => BuildContextMenu().Show(Forms.Control.MousePosition));
                }
            };
        }

        private void GracefulQuit()
        {
            EvalJs("window.EriiAPI && window.EriiAPI.farewell()");
            var t = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(900) };
            t.Tick += (_, __) => { t.Stop(); QuitNow(); };
            t.Start();
        }

        private void QuitNow()
        {
            SaveState();
            if (_tray != null)
            {
                _tray.Visible = false;
                _tray.Dispose();
                _tray = null;
            }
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
            if (st.stats == null) st.stats = new PetStats();
            if (string.IsNullOrEmpty(st.stats.first_met))
            {
                st.stats.first_met = DateTime.Now.ToString("yyyy-MM-dd");
            }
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
    }
}
