from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..db import SessionLocal
from ..models import ChatMessage, ChatThread

router = APIRouter(tags=["websocket"])


class ChatHub:
    def __init__(self) -> None:
        self.connections: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.connections.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.connections:
            self.connections.remove(ws)

    async def broadcast(self, payload: dict) -> None:
        text = json.dumps(payload)
        for ws in list(self.connections):
            try:
                await ws.send_text(text)
            except Exception:
                self.disconnect(ws)


hub = ChatHub()


@router.websocket("/ws/chat")
async def websocket_chat(ws: WebSocket):
    await hub.connect(ws)
    try:
        while True:
            raw = await ws.receive_text()
            data = json.loads(raw)
            thread_id = int(data["threadId"])
            body = str(data.get("body", "")).strip()
            sender_name = str(data.get("senderName", "BHUSHAN Dehadray"))
            sender_type = str(data.get("senderType", "team"))
            if not body:
                continue
            with SessionLocal() as db:
                thread = db.get(ChatThread, thread_id)
                if not thread:
                    continue
                msg = ChatMessage(thread_id=thread_id, sender_name=sender_name, sender_type=sender_type, body=body)
                thread.updated_at = datetime.now(timezone.utc)
                db.add(msg)
                db.commit()
                db.refresh(msg)
                await hub.broadcast({
                    "type": "message",
                    "message": {
                        "id": msg.id,
                        "threadId": thread_id,
                        "senderName": msg.sender_name,
                        "senderType": msg.sender_type,
                        "body": msg.body,
                        "createdAt": msg.created_at.isoformat(),
                    },
                })
    except WebSocketDisconnect:
        hub.disconnect(ws)
