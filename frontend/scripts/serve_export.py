"""Local-only clean URLs for testing the exported Expo web app."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import sys


class StaticExport(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        filename = super().translate_path(path)
        return filename + ".html" if os.path.isfile(filename + ".html") else filename


if __name__ == "__main__":
    root = Path(sys.argv[1]).resolve()
    if not (root / "index.html").is_file() or not (root / "_expo").is_dir():
        raise SystemExit("Pass the directory of a completed Expo web export")
    os.chdir(root)
    ThreadingHTTPServer(("127.0.0.1", 8081), StaticExport).serve_forever()
