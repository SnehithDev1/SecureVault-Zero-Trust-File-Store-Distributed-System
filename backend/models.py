from sqlalchemy import Column, ForeignKey, Integer, String, Boolean, DateTime
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, nullable=False)

    files = relationship("FileRecord", back_populates="user", cascade="all, delete-orphan")


class FileRecord(Base):
    __tablename__ = "file_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    filename = Column(String, nullable=False)
    s3_object_key = Column(String, nullable=True)
    scan_status = Column(String, nullable=False, default="PENDING_SCAN")
    file_size_bytes = Column(Integer, nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )

    user = relationship("User", back_populates="files")


class UploadToken(Base):
    __tablename__ = "upload_tokens"

    id = Column(Integer, primary_key=True, index=True)
    s3_object_key = Column(String, unique=True, index=True, nullable=False)
    file_record_id = Column(Integer, ForeignKey("file_records.id"), nullable=False)
    is_used = Column(Boolean, default=False)
    created_at = Column(
    DateTime(timezone=True),
    default=lambda: datetime.now(timezone.utc),
    )