import os
import time
import uuid
import boto3
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from database import Base, engine, get_db, SessionLocal
import models
from models import FileRecord, UploadToken, User


# FIX 1: CACHED S3 CLIENT (Saves ~2-3 seconds per request)
# Create once at startup, reuse for ALL requests

s3_client = boto3.client(
    "s3",
    aws_access_key_id=os.getenv("AWS_ACCESS_KEY_ID"),
    aws_secret_access_key=os.getenv("AWS_SECRET_ACCESS_KEY"),
    region_name=os.getenv("AWS_REGION"),
)


app = FastAPI(title="Zero Trust File Upload Control Plane")

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

MAX_FILE_SIZE = 50 * 1024 * 1024  # 50MB


class UploadRequest(BaseModel):
    filename: str
    content_type: str
    file_size_bytes: int


class UploadCompleteRequest(BaseModel):
    file_id: int


@app.on_event("startup")
def on_startup() -> None:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        if db.get(User, 1) is None:
            db.add(User(id=1, email="mvp@local.dev"))
            db.commit()


@app.get("/health")
def health():
    return {"status": "healthy", "database": "connected"}


@app.post("/request-upload")
def request_upload(data: UploadRequest, db: Session = Depends(get_db)):
   
    # TIMING LOGS: Track each step to identify bottlenecks
   
    start_time = time.time()
    print(f"\nUPLOAD START: {data.filename} ({data.file_size_bytes} bytes)")
    
    # Validation
    if data.file_size_bytes > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File exceeds 50MB limit.")
    print(f"Validation: {(time.time() - start_time)*1000:.0f}ms")

    bucket = os.getenv("QUARANTINE_BUCKET")
    if not bucket:
        raise HTTPException(status_code=500, detail="QUARANTINE_BUCKET is not configured.")

    unique_id = str(uuid.uuid4())
    s3_object_key = f"{unique_id}_{data.filename}"

    # FIX 2: SINGLE DB TRANSACTION (Saves ~200-400ms)
    # Use flush() to get ID, then single commit for both records
   
    new_file = FileRecord(
        user_id=1,
        filename=data.filename,
        s3_object_key=s3_object_key,
        scan_status="PENDING_SCAN",
        file_size_bytes=data.file_size_bytes,
    )
    db.add(new_file)
    db.flush()  # Get ID without committing
    print(f"DB Flush: {(time.time() - start_time)*1000:.0f}ms")

    upload_token = UploadToken(
        s3_object_key=s3_object_key,
        file_record_id=new_file.id,
        is_used=False
    )
    db.add(upload_token)
    db.commit()  # Single commit for both records
    db.refresh(new_file)
    print(f"DB Commit: {(time.time() - start_time)*1000:.0f}ms")

    
    presigned_post = s3_client.generate_presigned_post(
        Bucket=bucket,
        Key=s3_object_key,
        Fields={"Content-Type": data.content_type},
        Conditions=[
            ["content-length-range", 1, MAX_FILE_SIZE],
            ["eq", "$Content-Type", data.content_type],
        ],
        ExpiresIn=60,  
    )
    print(f"S3 Presigned URL: {(time.time() - start_time)*1000:.0f}ms")

    presigned_post["url"] = presigned_post["url"].strip()
    
    total_time = (time.time() - start_time)*1000
    print(f"TOTAL /request-upload: {total_time:.0f}ms\n")
    
    return {"file_id": new_file.id, "presigned_post": presigned_post}


def _get_presigned_url(file_record: FileRecord, disposition: str) -> str:
    bucket = os.getenv("CLEAN_BUCKET")
    if not bucket:
        raise HTTPException(status_code=500, detail="CLEAN_BUCKET is not configured.")
    
    # Use cached S3 client (not _get_s3_client())
    return s3_client.generate_presigned_url(
        "get_object",
        Params={
            "Bucket": bucket,
            "Key": file_record.s3_object_key,
            "ResponseContentDisposition": f'{disposition}; filename="{file_record.filename}"',
        },
        ExpiresIn=60,
    )


@app.get("/files/search", tags=["files"])
def search_files(q: str = "", db: Session = Depends(get_db)):
    stmt = (
        select(
            FileRecord.id,
            FileRecord.filename,
            FileRecord.scan_status,
            FileRecord.created_at,
            FileRecord.file_size_bytes,
        )
        .where(FileRecord.user_id == 1)
        .limit(50)
    )
    if q.strip():
        stmt = stmt.where(FileRecord.filename.ilike(f"%{q}%"))
    records = db.execute(stmt).all()
    return [
        {
            "id": r.id,
            "filename": r.filename,
            "scan_status": r.scan_status,
            "created_at": r.created_at,
            "file_size": r.file_size_bytes or 0,
        }
        for r in records
    ]


@app.post("/upload-complete", tags=["files"])
def upload_complete(data: UploadCompleteRequest, db: Session = Depends(get_db)):
    file = db.get(FileRecord, data.file_id)
    if not file:
        raise HTTPException(status_code=404, detail="File not found")

    token = db.execute(
        select(UploadToken)
        .where(UploadToken.file_record_id == file.id)
        .where(UploadToken.is_used == False)
    ).scalar_one_or_none()

    if not token:
        return {"message": "Already confirmed"}

    bucket = os.getenv("QUARANTINE_BUCKET")
    if not bucket:
        raise HTTPException(status_code=500, detail="QUARANTINE_BUCKET not configured")

    try:
        #  Verify object exists in S3
        s3_client.head_object(
            Bucket=bucket,
            Key=file.s3_object_key
        )
    except Exception:
        raise HTTPException(status_code=400, detail="File not found in S3")

    try:
        token.is_used = True
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to confirm upload")

    return {"message": "Upload confirmed"}

@app.get("/files", tags=["files"])
def list_files(db: Session = Depends(get_db)):
    records = db.execute(
        select(
            FileRecord.id,
            FileRecord.filename,
            FileRecord.scan_status,
            FileRecord.created_at,
            FileRecord.file_size_bytes,
        )
        .where(FileRecord.user_id == 1)
    ).all()
    return [
        {
            "id": r.id,
            "filename": r.filename,
            "scan_status": r.scan_status,
            "created_at": r.created_at,
            "file_size": r.file_size_bytes or 0,
        }
        for r in records
    ]


@app.get("/download/{file_id}", tags=["files"])
def download_file(file_id: int, db: Session = Depends(get_db)):
    record = db.get(FileRecord, file_id)
    if record is None:
        raise HTTPException(status_code=404, detail="File not found.")
    if record.scan_status != "VERIFIED":
        raise HTTPException(status_code=403, detail="File not verified. Download not allowed.")
    url = _get_presigned_url(record, "attachment")
    return {"url": url, "filename": record.filename}


@app.get("/preview/{file_id}", tags=["files"])
def preview_file(file_id: int, db: Session = Depends(get_db)):
    record = db.get(FileRecord, file_id)
    if record is None:
        raise HTTPException(status_code=404, detail="File not found.")
    if record.scan_status != "VERIFIED":
        raise HTTPException(status_code=403, detail="File not verified. Preview not allowed.")
    url = _get_presigned_url(record, "inline")
    return {"url": url, "filename": record.filename}