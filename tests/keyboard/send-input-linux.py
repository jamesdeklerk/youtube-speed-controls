# Dev-only helper for tests/keyboard/run.js on Linux (X11). Presses keys through the X server
# (XTest, by keycode), so the active XKB keyboard layout turns them into characters exactly as
# it does for a physical keyboard. Same commands as send-input.ps1: one per line on stdin, one
# JSON reply per line on stdout. Needs only libX11, libXtst and setxkbmap (standard on X11
# desktops); no packages to install.
#
# Safety: keys are only sent while the focused window's title contains the caller's token, and
# every key pressed is released again, even if it stops early. The original keyboard layout is
# restored by the caller ("activate" with the layout "window-layout" gave at the start).
import ctypes
import json
import subprocess
import sys
import time

x11 = ctypes.cdll.LoadLibrary("libX11.so.6")
xtst = ctypes.cdll.LoadLibrary("libXtst.so.6")

Window = ctypes.c_ulong
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XDefaultRootWindow.restype = Window
x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
x11.XQueryTree.argtypes = [ctypes.c_void_p, Window, ctypes.POINTER(Window), ctypes.POINTER(Window),
                           ctypes.POINTER(ctypes.POINTER(Window)), ctypes.POINTER(ctypes.c_uint)]
x11.XFetchName.argtypes = [ctypes.c_void_p, Window, ctypes.POINTER(ctypes.c_char_p)]
x11.XGetInputFocus.argtypes = [ctypes.c_void_p, ctypes.POINTER(Window), ctypes.POINTER(ctypes.c_int)]
x11.XSetInputFocus.argtypes = [ctypes.c_void_p, Window, ctypes.c_int, ctypes.c_ulong]
x11.XRaiseWindow.argtypes = [ctypes.c_void_p, Window]
x11.XQueryKeymap.argtypes = [ctypes.c_void_p, ctypes.c_char * 32]
x11.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
x11.XFree.argtypes = [ctypes.c_void_p]
xtst.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]

display = x11.XOpenDisplay(None)
if not display:
    print(json.dumps({"result": "error: can't open the X display"}), flush=True)
    sys.exit(1)

# Shift, Control, Alt, Super, AltGr (left and right)
MODIFIER_KEYCODES = [50, 62, 37, 105, 64, 108, 133, 134]


x11.XInternAtom.restype = ctypes.c_ulong
x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
x11.XGetWindowProperty.argtypes = [ctypes.c_void_p, Window, ctypes.c_ulong, ctypes.c_long, ctypes.c_long, ctypes.c_int,
                                   ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_int),
                                   ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_ulong),
                                   ctypes.POINTER(ctypes.POINTER(ctypes.c_ubyte))]
NET_WM_NAME = x11.XInternAtom(display, b"_NET_WM_NAME", 0)


def name(window):
    """The window's title: _NET_WM_NAME (UTF-8, what Chrome sets), else WM_NAME."""
    actual_type, actual_format = ctypes.c_ulong(), ctypes.c_int()
    count, remaining = ctypes.c_ulong(), ctypes.c_ulong()
    data = ctypes.POINTER(ctypes.c_ubyte)()
    if x11.XGetWindowProperty(display, window, NET_WM_NAME, 0, 1024, 0, 0, ctypes.byref(actual_type),
                              ctypes.byref(actual_format), ctypes.byref(count), ctypes.byref(remaining),
                              ctypes.byref(data)) == 0 and data:
        value = bytes(data[:count.value]).decode("utf-8", "replace")
        x11.XFree(data)
        if value:
            return value
    out = ctypes.c_char_p()
    if x11.XFetchName(display, window, ctypes.byref(out)) and out.value:
        return out.value.decode("utf-8", "replace")
    return ""


def children_and_parent(window):
    root, parent = Window(), Window()
    children = ctypes.POINTER(Window)()
    count = ctypes.c_uint()
    if not x11.XQueryTree(display, window, ctypes.byref(root), ctypes.byref(parent), ctypes.byref(children), ctypes.byref(count)):
        return [], 0
    result = [children[i] for i in range(count.value)]
    if children:
        x11.XFree(children)
    return result, parent.value


def find(token):
    stack = [x11.XDefaultRootWindow(display)]
    while stack:
        window = stack.pop()
        if token in name(window):
            return window
        stack.extend(children_and_parent(window)[0])
    return 0


def focused_title():
    focus, revert = Window(), ctypes.c_int()
    x11.XGetInputFocus(display, ctypes.byref(focus), ctypes.byref(revert))
    window = focus.value
    # The focus can be on a child of the titled top-level window
    while window > 1:
        title = name(window)
        if title:
            return title
        window = children_and_parent(window)[1]
    return ""


def is_foreground(token):
    return token in focused_title()


def focus(token):
    # A new window may not be mapped yet, and focus can bounce while it appears: keep trying
    for _ in range(15):
        window = find(token)
        if window:
            x11.XRaiseWindow(display, window)
            x11.XSetInputFocus(display, window, 2, 0)  # RevertToParent, CurrentTime
            x11.XSync(display, 0)
        time.sleep(0.2)
        if is_foreground(token):
            return True
    return False


def modifier_held():
    keys = (ctypes.c_char * 32)()
    x11.XQueryKeymap(display, keys)
    return any(keys[k // 8][0] & (1 << (k % 8)) for k in MODIFIER_KEYCODES)


def send(keycode, up):
    xtst.XTestFakeKeyEvent(display, keycode, 0 if up else 1, 0)
    x11.XSync(display, 0)


def press(token, steps):
    """steps: "keycode:extended:up" separated by commas (extended is unused on Linux)."""
    for _ in range(100):
        if not modifier_held():
            break
        time.sleep(0.05)
    else:
        return "modifier-held"
    down = []
    result = "ok"
    try:
        for step in steps.split(","):
            if not is_foreground(token):
                result = "taken" if down else "not-foreground"
                break
            keycode, _, up = step.split(":")
            keycode = int(keycode, 16)
            send(keycode, up == "1")
            if up == "1":
                down.remove(keycode)
            else:
                down.append(keycode)
            time.sleep(0.015)
    finally:
        for keycode in reversed(down):
            send(keycode, True)
    return result


def current_layout():
    query = subprocess.run(["setxkbmap", "-query"], capture_output=True, text=True).stdout
    values = dict(line.split(":", 1) for line in query.splitlines() if ":" in line)
    layout = values.get("layout", "").strip()
    variant = values.get("variant", "").strip()
    return f"{layout}({variant})" if variant else layout


def activate(layout):
    """layout: "de" or "in(ben_inscript)"."""
    base, _, variant = layout.partition("(")
    subprocess.run(["setxkbmap", "-layout", base, "-variant", variant.rstrip(")")],
                   capture_output=True, check=True)
    time.sleep(0.3)
    return current_layout()


def reply(value):
    print(json.dumps({"result": value}), flush=True)


reply("ready")
for line in sys.stdin:
    parts = line.split()
    if not parts:
        continue
    command = parts[0]
    try:
        if command == "layouts":
            reply([current_layout()])
        elif command == "load":
            reply(parts[1])
        elif command == "unload":
            reply(True)
        elif command == "focus":
            reply(focus(parts[1]))
        elif command == "foreground":
            reply(focused_title())
        elif command == "window-layout":
            reply(current_layout())
        elif command == "activate":
            reply(activate(parts[2]))
        elif command == "press":
            reply(press(parts[1], parts[2]))
        elif command == "exit":
            break
        else:
            reply("unknown-command")
    except Exception as error:  # report, keep serving
        reply(f"error: {error}")
