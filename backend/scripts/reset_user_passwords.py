"""One-off script to replace the placeholder senha_hash values in `usuarios`
with real Werkzeug password hashes, now that auth_service checks the hash
instead of comparing against a hardcoded string.

Usage:
    cd backend
    python scripts/reset_user_passwords.py [nova_senha]

If no password is given, defaults to "admin123" (the previous hardcoded
value) so existing logins keep working until each user changes their
password. Run this once after deploying the auth_service.py fix.
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv
from werkzeug.security import generate_password_hash

from app.db import get_connection

load_dotenv()


def main() -> None:
    nova_senha = sys.argv[1] if len(sys.argv) > 1 else "admin123"
    dsn = os.environ["DATABASE_URL"]
    novo_hash = generate_password_hash(nova_senha)

    with get_connection(dsn) as conn:
        cur = conn.cursor()
        cur.execute("SELECT id, email FROM usuarios")
        usuarios = cur.fetchall()

        cur.execute("UPDATE usuarios SET senha_hash = %s", (novo_hash,))

    print(f"Atualizados {len(usuarios)} usuarios com hash de senha valido:")
    for uid, email in usuarios:
        print(f"  - [{uid}] {email}")
    print(f"\nSenha temporaria definida para todos: {nova_senha!r}")
    print("Oriente cada usuario a trocar a senha assim que possivel.")


if __name__ == "__main__":
    main()
