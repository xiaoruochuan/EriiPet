using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Threading;
using Microsoft.Web.WebView2.WinForms;
using Forms = System.Windows.Forms;

namespace EriiPet
{
    /// <summary>
    /// Transparent DWM-composited host window adapted from CrossPet's DirectHost:
    /// - WS_EX_NOREDIRECTIONBITMAP + WS_EX_LAYERED + WinForms WebView2 for true per-pixel alpha
    /// - 30ms hit-rect polling toggles WS_EX_TRANSPARENT for pixel-level click-through
    /// - Hold Ctrl temporary yield (semi-transparent + click-through)
    /// - Native Win32 DragMove() via WM_NCLBUTTONDOWN/HTCAPTION for butter-smooth multi-monitor dragging
    /// </summary>
    public sealed class DirectHost : Forms.Form
    {
        public WebView2 Web { get; private set; }
        private readonly DispatcherTimer _passTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(30) };
        private List<Rectangle> _hitRects = new List<Rectangle>();
        private byte _alpha;
        private bool _topmost;
        private bool _yielding;

        public bool Topmost
        {
            get => _topmost;
            set
            {
                _topmost = value;
                if (IsHandleCreated)
                {
                    SetWindowPos(
                        Handle,
                        value ? HWND_TOPMOST : HWND_NOTOPMOST,
                        0, 0, 0, 0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE
                    );
                }
            }
        }

        public bool ForcePassThrough { get; set; }
        public bool MouseOverHit { get; private set; }
        public Func<int, IntPtr, bool> MessageHook { get; set; }

        public DirectHost(bool visible)
        {
            _alpha = visible ? (byte)255 : (byte)0;
            Web = new WebView2
            {
                DefaultBackgroundColor = Color.Transparent,
                Dock = Forms.DockStyle.Fill
            };
            Text = "上杉绘梨衣 · EriiPet";
            FormBorderStyle = Forms.FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = Forms.FormStartPosition.Manual;
            AutoScaleMode = Forms.AutoScaleMode.None;
            Bounds = new Rectangle(-10000, -10000, 320, 360);
            Controls.Add(Web);

            _passTimer.Tick += (_, __) => UpdatePassThrough();
            _passTimer.Start();
        }

        protected override bool ShowWithoutActivation => true;

        protected override Forms.CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ExStyle |= WS_EX_NOREDIRECTIONBITMAP | WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
                if (_topmost) cp.ExStyle |= WS_EX_TOPMOST;
                return cp;
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            SetLayeredWindowAttributes(Handle, 0, _alpha, LWA_ALPHA);
        }

        protected override void OnPaintBackground(Forms.PaintEventArgs e) { }

        protected override void WndProc(ref Forms.Message m)
        {
            if (MessageHook != null && MessageHook(m.Msg, m.WParam))
            {
                m.Result = IntPtr.Zero;
                return;
            }
            base.WndProc(ref m);
        }

        public void SetVisible(bool on)
        {
            _alpha = on ? (byte)255 : (byte)0;
            if (IsHandleCreated) SetLayeredWindowAttributes(Handle, 0, _alpha, LWA_ALPHA);
        }

        public void SetHitRects(IEnumerable<Rectangle> rects)
        {
            _hitRects = rects.ToList();
            UpdatePassThrough();
        }

        public void ClearHitRects()
        {
            _hitRects = new List<Rectangle>();
            MouseOverHit = false;
        }

        private void UpdatePassThrough()
        {
            if (!IsHandleCreated || IsDisposed) return;
            GetWindowRect(Handle, out var wr);
            GetCursorPos(out var p);
            var local = new Point(p.X - wr.Left, p.Y - wr.Top);
            var over = !ForcePassThrough && _hitRects.Any(r => r.Contains(local));
            MouseOverHit = over;

            // Don't toggle pass-through mid-drag while left mouse button is held
            if (!ForcePassThrough && (Forms.Control.MouseButtons & Forms.MouseButtons.Left) != 0)
                return;

            bool ctrlHeld = (GetAsyncKeyState(0x11) & 0x8000) != 0;
            bool wantYield = over && ctrlHeld;
            if (wantYield != _yielding)
            {
                _yielding = wantYield;
                try { Web?.CoreWebView2?.ExecuteScriptAsync($"window.EriiAPI && window.EriiAPI.setYield({(wantYield ? "true" : "false")})"); } catch { }
            }
            if (_yielding) over = false;

            int ex = GetWindowLong(Handle, GWL_EXSTYLE);
            int want = over ? (ex & ~WS_EX_TRANSPARENT) : (ex | WS_EX_TRANSPARENT);
            if (want != ex) SetWindowLong(Handle, GWL_EXSTYLE, want);
        }

        public void DragMove()
        {
            ReleaseCapture();
            SendMessage(Handle, 0xA1 /* WM_NCLBUTTONDOWN */, (IntPtr)2 /* HTCAPTION */, IntPtr.Zero);
        }

        public double DpiScale
        {
            get
            {
                if (!IsHandleCreated) return 1.0;
                try
                {
                    uint d = GetDpiForWindow(Handle);
                    return d > 0 ? d / 96.0 : 1.0;
                }
                catch { return 1.0; }
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) _passTimer.Stop();
            base.Dispose(disposing);
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int Left, Top, Right, Bottom; }

        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_TOPMOST = 0x00000008;
        public const int WS_EX_TRANSPARENT = 0x00000020;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_LAYERED = 0x00080000;
        public const int WS_EX_NOREDIRECTIONBITMAP = 0x00200000;
        public const int WS_EX_NOACTIVATE = 0x08000000;
        private const uint LWA_ALPHA = 2;
        private const uint SWP_NOSIZE = 0x0001, SWP_NOMOVE = 0x0002, SWP_NOACTIVATE = 0x0010;
        private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        private static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);

        [DllImport("user32.dll")] private static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);
        [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point p);
        [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int vKey);
        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr h, int idx);
        [DllImport("user32.dll")] private static extern int SetWindowLong(IntPtr h, int idx, int val);
        [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] private static extern bool ReleaseCapture();
        [DllImport("user32.dll")] private static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr h);
    }
}
