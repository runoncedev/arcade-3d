#!/usr/bin/env python3
"""Servidor local para el visor, sin caché: cada recarga trae main.js, jelly.js, etc. recién guardados.

Uso (desde esta carpeta):  python3 servir.py        → http://localhost:8000
                           python3 servir.py 9000   → otro puerto
"""
import http.server
import os
import sys


class SinCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


os.chdir(os.path.dirname(os.path.abspath(__file__)))
puerto = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
print(f'Visor en http://localhost:{puerto}  (Ctrl+C para cortar)')
http.server.ThreadingHTTPServer(('127.0.0.1', puerto), SinCache).serve_forever()
