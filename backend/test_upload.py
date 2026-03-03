import requests

# 1. Get fresh URL from /docs (make sure NO spaces!)
url = "https://zero-trust-quarantine-snehith-123.s3.amazonaws.com/"
url = url.strip()
print(repr(url))
# 2. Paste EXACT fields from /docs response
fields = {
      "Content-Type": "image/jpg",
      "key": "20ff58dd-b1b6-4cfe-afa0-b54685c72202_thor.jpg",
      "AWSAccessKeyId": "AKIAYQIKBLVGGVTGDLYK",
      "policy": "eyJleHBpcmF0aW9uIjogIjIwMjYtMDMtMDJUMDc6MDg6NDlaIiwgImNvbmRpdGlvbnMiOiBbWyJjb250ZW50LWxlbmd0aC1yYW5nZSIsIDEsIDUyNDI4ODAwXSwgWyJlcSIsICIkQ29udGVudC1UeXBlIiwgImltYWdlL2pwZyJdLCB7ImJ1Y2tldCI6ICJ6ZXJvLXRydXN0LXF1YXJhbnRpbmUtc25laGl0aC0xMjMifSwgeyJrZXkiOiAiMjBmZjU4ZGQtYjFiNi00Y2ZlLWFmYTAtYjU0Njg1YzcyMjAyX3Rob3IuanBnIn1dfQ==",
      "signature": "RnhkigQwHCclauKQzo+3kFCrSTg="
}

# 3. The file
file_path = "krishn.jpg"

print(f"Uploading to: {url}")
print(f"File exists: {file_path}")

with open(file_path, "rb") as f:
    files = {"file": (file_path, f)}
    response = requests.post(url, data=fields, files=files)

print(f"Status Code: {response.status_code}")
print(f"Response Headers: {dict(response.headers)}")
print(f"Response Body: {response.text}")

if response.status_code == 204:
    print("✅ SUCCESS! File uploaded.")
elif response.status_code == 403:
    print("❌ 403 Forbidden - Check presigned URL or bucket permissions")
elif response.status_code == 400:
    print("❌ 400 Bad Request - Check fields or Content-Type mismatch")
else:
    print(f"❌ Unexpected error: {response.status_code}")