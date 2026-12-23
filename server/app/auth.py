import secrets
from datetime import datetime, timezone

from fastapi import HTTPException, Request

from . import db

COOKIE_NAME = "ycfs_session"


def issue_token(conn, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    conn.execute(
        "INSERT INTO auth_sessions(token, user_id, created_at) VALUES(?,?,?)",
        (token, user_id, db.now()),
    )
    conn.commit()
    return token


def user_from_token(conn, token: str):
    if not token:
        return None
    row = conn.execute(
        "SELECT u.* FROM auth_sessions a JOIN users u ON u.id=a.user_id WHERE a.token=?",
        (token,),
    ).fetchone()
    return row


def current_user(request: Request):
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        auth = request.headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            token = auth.split(" ", 1)[1].strip()
    conn = db.connect()
    try:
        user = user_from_token(conn, token or "")
    finally:
        conn.close()
    if not user:
        raise HTTPException(status_code=401, detail="未登录或登录已失效")
    return user


def require_admin(user):
    if not user["is_admin"]:
        raise HTTPException(status_code=403, detail="仅管理员可访问")
    return user


def public_user(user) -> dict:
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "balance": round(float(user["balance"]), 4),
        "is_admin": bool(user["is_admin"]),
        "created_at": user["created_at"],
    }
