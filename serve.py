#!/usr/bin/env python3
"""Run the ukulele trainer on this computer, with the Songs tab.

    python3 serve.py          only this computer can open it
    python3 serve.py --lan    other devices on the same Wi-Fi can open it too

Songs are plain text files in the my-songs folder beside this file. That folder
is left out of git, so the words never go to GitHub. The online copy of the app
has no such folder and no Songs tab.
"""
import json
import os
import re
import socket
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

ROOT = os.path.dirname(os.path.abspath(__file__))
SONGS = os.path.join(ROOT, 'my-songs')
TRASH = os.path.join(SONGS, 'deleted')
PORT = 8137
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _\-',()&.!]{0,79}$")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def reply(self, code, body=b'', kind='text/plain; charset=utf-8'):
        self.send_response(code)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def song_path(self):
        """The file a /api/songs/<title> address names, or None if the title is not allowed."""
        name = unquote(self.path[len('/api/songs/'):]).strip()
        if not NAME.match(name) or name.endswith('.'):
            return None
        return os.path.join(SONGS, name + '.txt')

    def writable(self):
        # A page on another website cannot send this header without asking first,
        # and this server never says yes, so only the app itself can change songs.
        return self.headers.get('X-Uke') == '1' and self.path.startswith('/api/songs/')

    def do_GET(self):
        if self.path.split('?')[0] == '/api/songs':
            songs = []
            if os.path.isdir(SONGS):
                for f in sorted(os.listdir(SONGS), key=str.lower):
                    if f.endswith('.txt') and not f.startswith('.'):
                        with open(os.path.join(SONGS, f), encoding='utf-8', errors='replace') as fh:
                            songs.append({'name': f[:-4], 'text': fh.read()})
            return self.reply(200, json.dumps(songs).encode(), 'application/json')
        if self.path.startswith('/my-songs') or self.path.startswith('/.'):
            return self.reply(404)
        super().do_GET()

    def do_PUT(self):
        path = self.song_path() if self.writable() else None
        if not path:
            return self.reply(400, b'That title cannot be used as a file name.')
        size = int(self.headers.get('Content-Length') or 0)
        if size > 200_000:
            return self.reply(413, b'Too long.')
        text = self.rfile.read(size).decode('utf-8', errors='replace')
        os.makedirs(SONGS, exist_ok=True)
        with open(path, 'w', encoding='utf-8') as fh:
            fh.write(text)
        self.reply(204)

    def do_DELETE(self):
        path = self.song_path() if self.writable() else None
        if not path or not os.path.isfile(path):
            return self.reply(404)
        # Nothing is thrown away: the file moves to my-songs/deleted.
        os.makedirs(TRASH, exist_ok=True)
        os.replace(path, os.path.join(TRASH, os.path.basename(path)))
        self.reply(204)

    def log_message(self, *args):
        pass


def main():
    lan = '--lan' in sys.argv
    server = ThreadingHTTPServer(('0.0.0.0' if lan else '127.0.0.1', PORT), Handler)
    print(f'Ukulele trainer: http://localhost:{PORT}/')
    if lan:
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(('10.255.255.255', 1))
            print(f'On other devices on this Wi-Fi: http://{s.getsockname()[0]}:{PORT}/  (Songs tab only; the microphone needs this computer)')
            s.close()
        except OSError:
            pass
    print('Leave this window open while you play. Press Control-C to stop.')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
