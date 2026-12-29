"""Continuous training and a Windows sleep-prevention request."""
import ctypes
import os
import shutil
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOCK = threading.RLock()
STOP = threading.Event()
STATE = {"running": False, "stopping": False, "awake": False, "cycles": 0, "error": ""}

def status():
    with LOCK:
        return dict(STATE)

def keep_awake(enable):
    if os.name != "nt":
        raise RuntimeError("Keeping the PC awake requires Windows.")
    function = ctypes.windll.kernel32.SetThreadExecutionState
    function.argtypes = [ctypes.c_uint32]
    function.restype = ctypes.c_uint32
    flags = 0x80000001 if enable else 0x80000000
    if not function(flags):
        raise RuntimeError("Windows did not accept the keep-awake request.")

def request_screen_off():
    if os.name != "nt":
        raise RuntimeError("Turning the display off requires Windows.")
    from ctypes import wintypes
    post = ctypes.windll.user32.PostMessageW
    post.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
    post.restype = wintypes.BOOL
    if not post(0xffff, 0x0112, 0xf170, 2):
        raise RuntimeError("Windows did not accept the display-off request.")

def start(minutes, cycle, blank_screen=True):
    with LOCK:
        if STATE["running"]:
            raise RuntimeError("Continuous learning is already running.")
        STOP.clear()
        STATE.clear()
        STATE.update(running=True, stopping=False, awake=False, cycles=0, minutes=minutes,
                     started=time.time(), error="", latest=None, screenRequested=False, screenError="")
    def run():
        awake = False
        timer = None
        try:
            keep_awake(True)
            awake = True
            with LOCK:
                STATE["awake"] = True
            if blank_screen:
                def blank():
                    if STOP.is_set():
                        return
                    try:
                        request_screen_off()
                        with LOCK:
                            STATE["screenRequested"] = True
                    except Exception as exc:
                        with LOCK:
                            STATE["screenError"] = str(exc)
                timer = threading.Timer(15, blank)
                timer.daemon = True
                timer.start()
            parent = None
            while not STOP.is_set():
                if shutil.disk_usage(ROOT).free < 512 * 1024**2:
                    raise RuntimeError("Stopped because the drive has less than 512 MB free.")
                result = cycle(minutes, parent, STOP)
                if result:
                    parent = result
                    with LOCK:
                        STATE["cycles"] += 1
                        STATE["latest"] = result["id"]
                elif not STOP.is_set():
                    raise RuntimeError("Training did not produce a replacement. Check the training status.")
                STOP.wait(1)
        except Exception as exc:
            with LOCK:
                STATE["error"] = f"{type(exc).__name__}: {exc}"
        finally:
            if timer:
                timer.cancel()
            if awake:
                try:
                    keep_awake(False)
                except Exception as exc:
                    with LOCK:
                        STATE["error"] = STATE["error"] or str(exc)
            with LOCK:
                STATE.update(running=False, stopping=False, awake=False)
    threading.Thread(target=run, daemon=True).start()
    return status()

def stop():
    with LOCK:
        if STATE["running"]:
            STATE["stopping"] = True
            STOP.set()
        return status()
