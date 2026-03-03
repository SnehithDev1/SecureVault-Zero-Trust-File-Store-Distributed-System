import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL is not set. Please configure it in the environment or .env file."
    )

# ✅ Add pool_pre_ping=True to handle Neon's serverless connections
engine = create_engine(
    DATABASE_URL, 
    future=True,
    pool_pre_ping=True,   # Tests connection before each use
    pool_size=20,          # Keep 5 connections in pool
    max_overflow=50,      # Allow 10 extra connections if needed
    pool_recycle=300,     # Recycle connections every 5 minutes
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()