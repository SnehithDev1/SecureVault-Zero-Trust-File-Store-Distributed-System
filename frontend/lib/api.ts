const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// --- Types ---

export type ScanStatus = "VERIFIED" | "MALICIOUS" | "PENDING_SCAN";

export interface FileRecord {
  id: number;
  filename: string;
  scan_status: ScanStatus;
  created_at: string;
  file_size: number;
}

export interface PresignedPost {
  url: string;
  fields: Record<string, string>;
}

export interface RequestUploadResponse {
  file_id: number;
  presigned_post: PresignedPost;
}

export interface DownloadResponse {
  url: string;
  filename: string;
}

export interface HealthResponse {
  status: string;
  database: string;
}

// --- API Functions ---

export async function checkHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw new Error("Health check failed");
  return res.json();
}

export async function requestUpload(
  filename: string,
  contentType: string,
  fileSizeBytes: number
): Promise<RequestUploadResponse> {
  const res = await fetch(`${API_BASE}/request-upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename,
      content_type: contentType,
      file_size_bytes: fileSizeBytes,
    }),
  });
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Upload request failed: ${errorText}`);
  }
  return res.json();
}

export async function uploadToS3(
  presignedPost: PresignedPost,
  file: File
): Promise<void> {
  const formData = new FormData();
  Object.entries(presignedPost.fields).forEach(([key, value]) => {
    formData.append(key, value);
  });
  formData.append("file", file); // Actual file MUST be last

  const res = await fetch(presignedPost.url, {
    method: "POST",
    body: formData,
  });

  if (!res.ok && res.status !== 204) {
    throw new Error("Failed to upload file to S3");
  }
}

export async function confirmUpload(fileId: number): Promise<void> {
  const res = await fetch(`${API_BASE}/upload-complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_id: fileId }),
  });
  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Upload confirm failed: ${errorText}`);
  }
}

export async function searchFiles(query?: string): Promise<FileRecord[]> {
  const url = query
    ? `${API_BASE}/files/search?q=${encodeURIComponent(query)}`
    : `${API_BASE}/files`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch files");
  return res.json();
}

export async function getDownloadUrl(
  fileId: number
): Promise<DownloadResponse> {
  const res = await fetch(`${API_BASE}/download/${fileId}`);
  if (!res.ok) {
    if (res.status === 403) {
      throw new Error("File not yet verified for download");
    }
    throw new Error("Failed to get download URL");
  }
  return res.json();
}

export async function getPreviewUrl(
  fileId: number
): Promise<DownloadResponse> {
  const res = await fetch(`${API_BASE}/preview/${fileId}`);
  if (!res.ok) {
    if (res.status === 403) {
      throw new Error("File not yet verified for preview");
    }
    throw new Error("Failed to get preview URL");
  }
  return res.json();
}
