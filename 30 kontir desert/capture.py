"""Android ekranidan USB orqali eng so‘nggi kadrni oladi."""

import subprocess
import threading
import time

import numpy as np

WIDTH, HEIGHT = 960, 432


def usb_device():
    """Avtomatik tanlash faqat bitta tayyor USB qurilma bilan ishlaydi."""
    result = subprocess.run(
        ["adb", "devices", "-l"], capture_output=True, text=True,
        check=True, timeout=5,
    )
    serials = []
    for line in result.stdout.splitlines()[1:]:
        fields = line.split()
        if len(fields) >= 3 and fields[1] == "device" and "usb:" in line:
            serials.append(fields[0])
    if len(serials) != 1:
        raise ValueError(
            "Bitta USB telefon ulang va USB debugging so‘rovini tasdiqlang. "
            "Holatni 'adb devices -l' bilan ko‘ring."
        )
    return serials[0]


class Screen:
    """H.264 videoni FFmpeg yechadi. Oldingi kadrlar navbatda qolmaydi."""

    def __init__(self, serial):
        self.serial = serial
        self.latest = None
        self.closed = threading.Event()
        self.thread = threading.Thread(target=self._read, daemon=True)
        self.recorder = None
        self.decoder = None

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.closed.set()
        self._stop()
        self.thread.join(timeout=2)

    def _stop(self):
        for process in (self.decoder, self.recorder):
            if process is not None and process.poll() is None:
                process.terminate()

    def _read(self):
        while not self.closed.is_set():
            started = time.monotonic()
            try:
                self._read_stream()
            except (OSError, subprocess.SubprocessError) as error:
                print(f"USB video xatosi: {error}", flush=True)
            finally:
                self._stop()
                for process in (self.decoder, self.recorder):
                    if process is not None:
                        try:
                            process.wait(timeout=1)
                        except subprocess.TimeoutExpired:
                            process.kill()
                            process.wait()
                self.latest = None
            # Kabel uzilganida qayta ulanishni kutamiz.
            self.closed.wait(max(0, 1 - (time.monotonic() - started)))

    def _read_stream(self):
        self.recorder = subprocess.Popen(
            ["adb", "-s", self.serial, "exec-out", "screenrecord",
             "--output-format=h264", "--size", f"{WIDTH}x{HEIGHT}",
             "--bit-rate", "4M", "--time-limit", "180", "-"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        )
        if self.closed.is_set():
            return
        with self.recorder.stdout as encoded:
            self.decoder = subprocess.Popen(
                ["ffmpeg", "-nostdin", "-loglevel", "error", "-flags", "low_delay",
                 "-probesize", "32", "-analyzeduration", "0", "-f", "h264",
                 "-threads", "1", "-i", "pipe:0", "-an", "-vf",
                 f"scale={WIDTH}:{HEIGHT},format=gray", "-f", "rawvideo",
                 "-pix_fmt", "gray", "-threads", "1", "pipe:1"],
                stdin=encoded, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            )
        if self.closed.is_set():
            return
        with self.decoder.stdout as decoded:
            while not self.closed.is_set():
                data = decoded.read(WIDTH * HEIGHT)
                if len(data) != WIDTH * HEIGHT:
                    break
                frame = np.frombuffer(data, np.uint8).reshape(HEIGHT, WIDTH)
                self.latest = (time.monotonic(), frame)
