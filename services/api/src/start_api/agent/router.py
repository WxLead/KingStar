"""HTTP routes for the research assistant (session log + dsh-backed turns)."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from start_api.agent import session_log
from start_api.agent.harness_gateway import interrupt_session, request_cancel, run_turn

router = APIRouter(prefix="/api/v1/agent", tags=["agent"])


@router.get("/capabilities")
def capabilities() -> dict[str, bool]:
    return {"reference_attachments": True}


class CreateSessionBody(BaseModel):
    title: str = Field(default="", max_length=200)
    project_id: str | None = None


class UpdateSessionBody(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    pinned: bool | None = None
    project_id: str | None = None


class CreateProjectBody(BaseModel):
    path: str = Field(..., min_length=1)
    name: str = Field(default="", max_length=200)


class RenameProjectBody(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)


class TurnAttachment(BaseModel):
    kind: Literal["paper", "note"]
    id: str = Field(..., min_length=1, max_length=200)
    title: str = Field(default="", max_length=200)


class TurnBody(BaseModel):
    goal: str = Field(..., min_length=1, max_length=8000)
    attachments: list[TurnAttachment] = Field(default_factory=list, max_length=8)


class ConfirmBody(BaseModel):
    confirm_id: str = Field(..., min_length=1, max_length=80)
    approved: bool = True


@router.post("/sessions")
def create_session(body: CreateSessionBody | None = None) -> dict[str, Any]:
    session_log.ensure_agent_tables()
    title = (body.title if body else "") or ""
    project_id = body.project_id if body else None
    if project_id and not session_log.get_project(project_id):
        raise HTTPException(status_code=404, detail="找不到该项目")
    return session_log.create_session(title=title, project_id=project_id)


@router.get("/projects")
def list_projects() -> dict[str, Any]:
    return {"items": session_log.list_projects()}


@router.post("/projects/select-directory")
def select_project_directory() -> dict[str, str | None]:
    """Open a native directory chooser when the desktop bridge predates this feature."""
    try:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        try:
            path = filedialog.askdirectory(parent=root, title="选择项目文件夹", mustexist=True)
        finally:
            root.destroy()
        return {"path": path or None}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail="无法打开系统文件夹选择器，请重启 KingStar 桌面版") from exc


@router.post("/projects")
def create_project(body: CreateProjectBody) -> dict[str, Any]:
    try:
        return session_log.create_project(body.path.strip(), name=body.name)
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="请选择存在的本地文件夹") from exc


@router.patch("/projects/{project_id}")
def rename_project(project_id: str, body: RenameProjectBody) -> dict[str, Any]:
    if not body.name.strip():
        raise HTTPException(status_code=400, detail="项目名称不能为空")
    project = session_log.rename_project(project_id, body.name.strip())
    if not project:
        raise HTTPException(status_code=404, detail="找不到该项目")
    return project


@router.delete("/projects/{project_id}")
def remove_project(project_id: str) -> dict[str, Any]:
    if not session_log.remove_project(project_id):
        raise HTTPException(status_code=404, detail="找不到该项目")
    return {"ok": True}


@router.get("/sessions")
def list_sessions(limit: int = 30) -> dict[str, Any]:
    session_log.ensure_agent_tables()
    return {"items": session_log.list_sessions(limit=limit)}


@router.get("/sessions/archived")
def list_archived_sessions(limit: int = 100) -> dict[str, Any]:
    return {"items": session_log.list_archived_sessions(limit=limit)}


@router.get("/sessions/{session_id}")
def get_session(session_id: str) -> dict[str, Any]:
    session_log.ensure_agent_tables()
    sess = session_log.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="session not found")
    return {"session": sess}


@router.patch("/sessions/{session_id}")
def update_session(session_id: str, body: UpdateSessionBody) -> dict[str, Any]:
    title = body.title.strip() if body.title is not None else None
    if title == "":
        raise HTTPException(status_code=400, detail="会话名称不能为空")
    change_project = "project_id" in body.model_fields_set
    if title is None and body.pinned is None and not change_project:
        raise HTTPException(status_code=400, detail="需要指定会话修改内容")
    if change_project and body.project_id and not session_log.get_project(body.project_id):
        raise HTTPException(status_code=404, detail="找不到该项目")
    session = session_log.update_session(session_id, title=title, pinned=body.pinned, project_id=body.project_id, change_project=change_project)
    if session is None:
        raise HTTPException(status_code=404, detail="找不到该会话")
    return {"session": session}


@router.get("/sessions/{session_id}/events")
def get_events(session_id: str, after_seq: int = 0, limit: int = 2000) -> dict[str, Any]:
    session_log.ensure_agent_tables()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    return {"items": session_log.list_events(session_id, after_seq=after_seq, limit=limit)}


@router.post("/sessions/{session_id}/archive")
def archive_session(session_id: str) -> dict[str, Any]:
    session_log.ensure_agent_tables()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    session_log.archive_session(session_id)
    return {"ok": True, "session_id": session_id}


@router.post("/sessions/{session_id}/restore")
def restore_session(session_id: str) -> dict[str, Any]:
    if not session_log.restore_session(session_id):
        raise HTTPException(status_code=404, detail="archived session not found")
    return {"ok": True, "session_id": session_id}


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str) -> dict[str, Any]:
    session_log.ensure_agent_tables()
    if not session_log.delete_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    return {"ok": True, "session_id": session_id}


@router.post("/sessions/{session_id}/turns")
def start_turn(session_id: str, body: TurnBody) -> StreamingResponse:
    session_log.ensure_agent_tables()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    goal = body.goal.strip()
    if not goal:
        raise HTTPException(status_code=400, detail="goal is required")
    turn = session_log.create_turn(session_id, goal)
    turn_id = turn["turn_id"]
    return StreamingResponse(
        run_turn(session_id, turn_id, goal, [item.model_dump() for item in body.attachments]),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            "X-KingStar-Agent-Session-Id": session_id,
            "X-KingStar-Agent-Turn-Id": turn_id,
        },
    )


@router.post("/sessions/{session_id}/turns/{turn_id}/confirm")
def confirm_turn(session_id: str, turn_id: str, body: ConfirmBody) -> dict[str, Any]:
    """Product confirm gate is unused on the dsh path (P0); kept for API compatibility."""
    session_log.ensure_agent_tables()
    turn = session_log.get_turn(turn_id)
    if not turn or turn.get("session_id") != session_id:
        raise HTTPException(status_code=404, detail="turn not found")
    return {
        "ok": True,
        "approved": body.approved,
        "confirm_id": body.confirm_id,
        "noop": True,
        "message": "dsh path does not wait on product confirm",
    }


@router.post("/sessions/{session_id}/interrupt")
def interrupt_session_route(session_id: str) -> dict[str, Any]:
    """Hard-stop the in-flight dsh turn for this session (kills runtime process)."""
    session_log.ensure_agent_tables()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    return interrupt_session(session_id)


@router.post("/sessions/{session_id}/turns/{turn_id}/truncate")
def truncate_from_turn(session_id: str, turn_id: str) -> dict[str, Any]:
    """Drop this turn and everything after it (for rewrite / regenerate)."""
    session_log.ensure_agent_tables()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    # Stop live work first if this session is mid-run.
    interrupt_session(session_id)
    result = session_log.truncate_from_turn(session_id, turn_id)
    if not result:
        raise HTTPException(status_code=404, detail="turn not found")
    return result


@router.get("/sessions/{session_id}/artifacts")
def list_artifacts(session_id: str, limit: int = 100) -> dict[str, Any]:
    from start_api.agent import artifacts

    session_log.ensure_agent_tables()
    artifacts.ensure_artifact_table()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    items = artifacts.list_artifacts(session_id, limit=limit)
    return {"items": [artifacts.public_view(a, include_content=True) for a in items]}


@router.get("/sessions/{session_id}/artifacts/{artifact_id}")
def get_artifact(session_id: str, artifact_id: str) -> dict[str, Any]:
    from start_api.agent import artifacts

    session_log.ensure_agent_tables()
    artifacts.ensure_artifact_table()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    art = artifacts.get_artifact(artifact_id)
    if not art or art.get("session_id") != session_id:
        raise HTTPException(status_code=404, detail="artifact not found")
    return {"artifact": artifacts.public_view(art, include_content=True)}


class ArtifactPatchBody(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    status: str | None = Field(default=None, max_length=32)


@router.patch("/sessions/{session_id}/artifacts/{artifact_id}")
def patch_artifact(session_id: str, artifact_id: str, body: ArtifactPatchBody) -> dict[str, Any]:
    from start_api.agent import artifacts

    session_log.ensure_agent_tables()
    artifacts.ensure_artifact_table()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    if body.title is None and body.status is None:
        raise HTTPException(status_code=400, detail="title or status required")
    try:
        art = artifacts.update_artifact(
            session_id,
            artifact_id,
            title=body.title,
            status=body.status,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not art:
        raise HTTPException(status_code=404, detail="artifact not found")
    return {"artifact": artifacts.public_view(art, include_content=True)}


@router.delete("/sessions/{session_id}/artifacts/{artifact_id}")
def delete_artifact(session_id: str, artifact_id: str) -> dict[str, Any]:
    from start_api.agent import artifacts

    session_log.ensure_agent_tables()
    artifacts.ensure_artifact_table()
    if not session_log.get_session(session_id):
        raise HTTPException(status_code=404, detail="session not found")
    if not artifacts.delete_artifact(session_id, artifact_id):
        raise HTTPException(status_code=404, detail="artifact not found")
    return {"ok": True, "session_id": session_id, "artifact_id": artifact_id}


@router.post("/sessions/{session_id}/turns/{turn_id}/cancel")
def cancel_turn(session_id: str, turn_id: str) -> dict[str, Any]:
    session_log.ensure_agent_tables()
    turn = session_log.get_turn(turn_id)
    if turn and turn.get("session_id") != session_id:
        raise HTTPException(status_code=404, detail="turn not found")
    cancelled = request_cancel(turn_id)
    if not cancelled:
        return interrupt_session(session_id)
    if turn and turn.get("status") in {"running", "waiting_confirm"}:
        session_log.update_turn(turn_id, status="cancelled", error="user interrupted")
    return {"ok": True, "turn_id": turn_id, "interrupted": True}
