"""
AWS Lambda function: scans files uploaded to S3 Quarantine.
Uses filetype for MIME detection, pg8000 for Neon DB, boto3 for S3.
"""

import os
import ssl
from urllib.parse import unquote_plus, urlparse

import boto3
import filetype
from pg8000.native import Connection


def _parse_database_url(url: str) -> dict:
    """Parse DATABASE_URL into host, user, password, database."""
    parsed = urlparse(url)
    host = parsed.hostname
    port = parsed.port or 5432
    user = parsed.username
    password = parsed.password
    database = (parsed.path or "").lstrip("/")
    return {"host": host, "port": port, "user": user, "password": password, "database": database}


def _is_safe_kind(kind) -> bool:
    """Return True if filetype kind is considered safe (image, pdf, video, text)."""
    if kind is None:
        return False
    mime = (kind.mime or "").lower()
    if mime.startswith(("image/", "application/pdf", "video/", "text/")):
        return True
    if mime.startswith(
        (
            "application/x-executable",
            "application/x-sharedlib",
            "application/x-pie-executable",
            "application/octet-stream",
        )
    ):
        return False
    return False


def lambda_handler(event, context):
    try:
        print("Lambda invoked")

        # 1. Parse S3 event
        record = event["Records"][0]
        bucket = record["s3"]["bucket"]["name"]
        key = unquote_plus(record["s3"]["object"]["key"])
        print(f"S3 event: bucket={bucket}, key={key}")

        # 2. Download first 2048 bytes for MIME check
        s3 = boto3.client("s3")
        resp = s3.get_object(Bucket=bucket, Key=key, Range="bytes=0-2048")
        first_bytes = resp["Body"].read()
        print(f"Downloaded {len(first_bytes)} bytes from S3")

        # 3. MIME check via filetype
        kind = filetype.guess(first_bytes)
        if kind is None:
            scan_status = "MALICIOUS"
            print("filetype.guess returned None -> MALICIOUS")
        elif _is_safe_kind(kind):
            scan_status = "VERIFIED"
            print(f"Safe type: {kind.mime} -> VERIFIED")
        else:
            scan_status = "MALICIOUS"
            print(f"Unsafe/unknown type: {kind.mime if kind else 'unknown'} -> MALICIOUS")

        # 4. Connect to DB and update file_records
        database_url = os.environ["DATABASE_URL"]
        params = _parse_database_url(database_url)
        ssl_ctx = ssl.create_default_context()
        conn = Connection(
            host=params["host"],
            port=params["port"],
            user=params["user"],
            password=params["password"],
            database=params["database"],
            ssl_context=ssl_ctx,
        )
        print("Connected to database")

        conn.run(
            "UPDATE file_records SET scan_status = :status WHERE s3_object_key = :key",
            status=scan_status,
            key=key,
        )
        print(f"Updated file_records: scan_status={scan_status} for key={key}")
        
        # ✅ NEW: Mark upload token as used (prevents replay attacks)
        try:
            conn.run(
                "UPDATE upload_tokens SET is_used = TRUE WHERE s3_object_key = :key",
                key=key
            )
            print(f"Marked upload token as used for key={key}")
        except Exception as token_error:
            print(f"Warning: Could not update upload token: {token_error}")
        
        conn.close()

        # 5. Move / delete file
        quarantine_bucket = os.environ["QUARANTINE_BUCKET"]
        clean_bucket = os.environ["CLEAN_BUCKET"]

        if scan_status == "VERIFIED":
            s3.copy_object(
                CopySource={"Bucket": quarantine_bucket, "Key": key},
                Bucket=clean_bucket,
                Key=key,
            )
            print(f"Copied to CLEAN_BUCKET: {key}")
            s3.delete_object(Bucket=quarantine_bucket, Key=key)
            print(f"Deleted from QUARANTINE_BUCKET: {key}")
        else:
            s3.delete_object(Bucket=quarantine_bucket, Key=key)
            print(f"Deleted MALICIOUS file from QUARANTINE_BUCKET: {key}")

        print("Lambda completed successfully")
        return {"statusCode": 200, "body": f"Scan completed: {scan_status}"}

    except Exception as e:
        print(f"Lambda error: {e}")
        raise