from fastapi import FastAPI, Depends, Header, HTTPException
from sqlmodel import SQLModel, Field, create_engine, Session, select
from typing import List, Optional
from pydantic import BaseModel
import os

API_KEY = os.getenv("API_KEY", "dev-api-key")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./faultmate.db")

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {})


class Dtc(BaseModel):
    code: str
    description: str
    severity: str


class Scan(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    timestamp: str
    source: str
    dtcs_json: str  # JSON string for simplicity


def get_session():
    with Session(engine) as session:
        yield session


def require_api_key(x_api_key: Optional[str] = Header(default=None)):
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid API key")


app = FastAPI(title="FaultMate API")


@app.on_event("startup")
def on_startup():
    SQLModel.metadata.create_all(engine)


class ScanIn(BaseModel):
    timestamp: str
    source: str
    dtcs: List[Dtc]


@app.post("/scan", dependencies=[Depends(require_api_key)])
def post_scan(payload: ScanIn, session: Session = Depends(get_session)):
    import json
    scan = Scan(timestamp=payload.timestamp, source=payload.source, dtcs_json=json.dumps([d.model_dump() for d in payload.dtcs]))
    session.add(scan)
    session.commit()
    session.refresh(scan)
    return {"id": scan.id}


@app.get("/history")
def get_history(limit: int = 20, session: Session = Depends(get_session)):
    import json
    stmt = select(Scan).order_by(Scan.id.desc()).limit(limit)
    rows = session.exec(stmt).all()
    out = []
    for r in rows:
        out.append({
            "timestamp": r.timestamp,
            "source": r.source,
            "dtcs": json.loads(r.dtcs_json or "[]"),
        })
    return out


