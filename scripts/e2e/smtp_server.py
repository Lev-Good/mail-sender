"""Tiny local SMTP sink used only by the automated tests (no TLS, accepts any login)."""
import os
import socket
import sys
import threading

OUTBOX = sys.argv[2] if len(sys.argv) > 2 else "outbox"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 2526
os.makedirs(OUTBOX, exist_ok=True)
counter = [0]
lock = threading.Lock()


def handle(conn):
    f = conn.makefile("rb")
    w = lambda s: conn.sendall((s + "\r\n").encode("utf-8"))
    w("220 localhost DorYotze test SMTP")
    mail_from = rcpt = None
    try:
        while True:
            line = f.readline()
            if not line:
                return
            cmd = line.decode("utf-8", "replace").strip()
            up = cmd.upper()
            if up.startswith("EHLO") or up.startswith("HELO"):
                w("250-localhost")
                w("250-AUTH PLAIN LOGIN")
                w("250 SIZE 52428800")
            elif up.startswith("AUTH PLAIN"):
                parts = cmd.split()
                if len(parts) < 3:
                    w("334 ")
                    f.readline()
                w("235 2.7.0 Authentication successful")
            elif up.startswith("AUTH LOGIN"):
                w("334 VXNlcm5hbWU6")
                f.readline()
                w("334 UGFzc3dvcmQ6")
                f.readline()
                w("235 2.7.0 Authentication successful")
            elif up.startswith("MAIL FROM"):
                mail_from = cmd
                w("250 OK")
            elif up.startswith("RCPT TO"):
                rcpt = cmd
                w("250 OK")
            elif up == "DATA":
                w("354 End data with <CR><LF>.<CR><LF>")
                chunks = []
                while True:
                    dl = f.readline()
                    if not dl or dl in (b".\r\n", b".\n"):
                        break
                    if dl.startswith(b".."):
                        dl = dl[1:]
                    chunks.append(dl)
                with lock:
                    counter[0] += 1
                    name = f"msg-{counter[0]:03d}.eml"
                with open(os.path.join(OUTBOX, name), "wb") as fh:
                    fh.write(b"X-Test-Envelope: " + (mail_from or "").encode() + b" | " + (rcpt or "").encode() + b"\r\n")
                    fh.writelines(chunks)
                w("250 2.0.0 OK queued")
            elif up == "RSET":
                mail_from = rcpt = None
                w("250 OK")
            elif up == "NOOP":
                w("250 OK")
            elif up == "QUIT":
                w("221 Bye")
                return
            else:
                w("250 OK")
    except Exception as exc:  # keep the test server alive
        print("smtp handler error:", exc, flush=True)
    finally:
        try:
            conn.close()
        except Exception:
            pass


srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", PORT))
srv.listen(20)
print(f"SMTP test sink on 127.0.0.1:{PORT} -> {OUTBOX}", flush=True)
while True:
    c, _ = srv.accept()
    threading.Thread(target=handle, args=(c,), daemon=True).start()
