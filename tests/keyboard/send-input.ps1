# Dev-only helper for tests/keyboard/windows.js. Sends key presses through Windows itself
# (SendInput, by scan code), so the active keyboard layout turns them into characters exactly
# as it does for a physical keyboard. Reads one command per line on stdin, answers one JSON
# line on stdout.
#
# Safety: keys are only ever sent while the foreground window's title contains the token the
# caller gives, so they can't go to any other window. Layouts are loaded for the session only
# (never added to the user's settings) and the caller unloads them again.

$ErrorActionPreference = "Stop"

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class KeyboardInput {
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)]
    struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public InputUnion u; }

    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int max);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc proc, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr pid);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadKeyboardLayout(string klid, uint flags);
    [DllImport("user32.dll")] static extern bool UnloadKeyboardLayout(IntPtr hkl);
    [DllImport("user32.dll")] static extern int GetKeyboardLayoutList(int n, IntPtr[] list);
    [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint threadId);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);

    // Shift, Ctrl, Alt, Windows: a key held on the real keyboard would mix into the presses
    static readonly int[] MODIFIERS = { 0x10, 0x11, 0x12, 0x5B, 0x5C };
    static bool ModifierHeld() {
        foreach (int vk in MODIFIERS) if ((GetAsyncKeyState(vk) & 0x8000) != 0) return true;
        return false;
    }

    const uint KEYEVENTF_EXTENDEDKEY = 0x1, KEYEVENTF_KEYUP = 0x2, KEYEVENTF_SCANCODE = 0x8;
    const uint WM_INPUTLANGCHANGEREQUEST = 0x50;

    static string Title(IntPtr hWnd) {
        var s = new StringBuilder(512);
        GetWindowText(hWnd, s, s.Capacity);
        return s.ToString();
    }

    public static IntPtr Find(string token) {
        IntPtr found = IntPtr.Zero;
        EnumWindows((h, l) => {
            if (IsWindowVisible(h) && Title(h).Contains(token)) { found = h; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    public static bool IsForeground(string token) {
        return Title(GetForegroundWindow()).Contains(token);
    }

    public static string ForegroundTitle() { return Title(GetForegroundWindow()); }

    public static bool Focus(string token) {
        IntPtr h = Find(token);
        if (h == IntPtr.Zero) return false;
        if (IsIconic(h)) ShowWindow(h, 9);
        uint me = GetCurrentThreadId();
        uint fg = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
        AttachThreadInput(me, fg, true);
        BringWindowToTop(h);
        SetForegroundWindow(h);
        AttachThreadInput(me, fg, false);
        Thread.Sleep(200);
        return IsForeground(token);
    }

    public static string Hex(IntPtr p) { return ((ulong)p.ToInt64()).ToString("X"); }
    static IntPtr FromHex(string s) { return new IntPtr((long)Convert.ToUInt64(s, 16)); }

    public static string[] Layouts() {
        int n = GetKeyboardLayoutList(0, null);
        var list = new IntPtr[n];
        GetKeyboardLayoutList(n, list);
        var result = new List<string>();
        foreach (var p in list) result.Add(Hex(p));
        return result.ToArray();
    }

    public static string Load(string klid) { return Hex(LoadKeyboardLayout(klid, 0)); }
    public static bool Unload(string hkl) { return UnloadKeyboardLayout(FromHex(hkl)); }

    public static string WindowLayout(string token) {
        IntPtr h = Find(token);
        if (h == IntPtr.Zero) return "";
        return Hex(GetKeyboardLayout(GetWindowThreadProcessId(h, IntPtr.Zero)));
    }

    public static string Activate(string token, string hkl) {
        IntPtr h = Find(token);
        if (h == IntPtr.Zero) return "";
        PostMessage(h, WM_INPUTLANGCHANGEREQUEST, IntPtr.Zero, FromHex(hkl));
        for (int i = 0; i < 40; i++) {
            Thread.Sleep(25);
            string now = WindowLayout(token);
            if (now == hkl) return now;
        }
        return WindowLayout(token);
    }

    static bool Send(ushort scan, bool extended, bool up) {
        var input = new INPUT { type = 1 };
        input.u.ki.wScan = scan;
        input.u.ki.dwFlags = KEYEVENTF_SCANCODE | (extended ? KEYEVENTF_EXTENDEDKEY : 0) | (up ? KEYEVENTF_KEYUP : 0);
        return SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT))) == 1;
    }

    // steps: "scan:extended:up" separated by commas, e.g. "1D:0:0,29:0:0,29:0:1,1D:0:1".
    // If it stops early, every key it pressed is released again, so none is left held down.
    public static string Press(string token, string steps) {
        for (int i = 0; ModifierHeld(); i++) {
            if (i == 100) return "modifier-held";
            Thread.Sleep(50);
        }
        var down = new List<string>();
        string result = "ok";
        try {
            foreach (var step in steps.Split(',')) {
                // Something else came to the front: before the first key, nothing was sent;
                // after it, a key in this press was taken (e.g. another app's global shortcut)
                if (!IsForeground(token)) { result = down.Count == 0 ? "not-foreground" : "taken"; break; }
                var p = step.Split(':');
                string key = p[0] + ":" + p[1];
                if (!Send(Convert.ToUInt16(p[0], 16), p[1] == "1", p[2] == "1")) { result = "sendinput-failed"; break; }
                if (p[2] == "1") down.Remove(key); else down.Add(key);
                Thread.Sleep(15);
            }
        } finally {
            down.Reverse();
            foreach (var key in down) {
                var p = key.Split(':');
                Send(Convert.ToUInt16(p[0], 16), p[1] == "1", true);
            }
        }
        return result;
    }
}
"@

function Write-Reply($value) {
    [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ result = $value }))
    [Console]::Out.Flush()
}

[Console]::Out.WriteLine('{"result":"ready"}')
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
    $parts = $line.Split(" ")
    try {
        switch ($parts[0]) {
            "layouts" { Write-Reply @([KeyboardInput]::Layouts()) }
            "load" { Write-Reply ([KeyboardInput]::Load($parts[1])) }
            "unload" { Write-Reply ([KeyboardInput]::Unload($parts[1])) }
            "focus" { Write-Reply ([KeyboardInput]::Focus($parts[1])) }
            "foreground" { Write-Reply ([KeyboardInput]::ForegroundTitle()) }
            "window-layout" { Write-Reply ([KeyboardInput]::WindowLayout($parts[1])) }
            "activate" { Write-Reply ([KeyboardInput]::Activate($parts[1], $parts[2])) }
            "press" { Write-Reply ([KeyboardInput]::Press($parts[1], $parts[2])) }
            "exit" { exit 0 }
            default { Write-Reply "unknown-command" }
        }
    } catch {
        Write-Reply ("error: " + $_.Exception.Message)
    }
}
