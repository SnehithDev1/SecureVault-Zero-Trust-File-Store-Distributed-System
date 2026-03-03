"use client";

import { useCallback, useRef, useState } from "react";
import { Upload, X, FileIcon, CheckCircle2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { requestUpload, uploadToS3, confirmUpload } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

interface UploadZoneProps {
  onUploadComplete: () => void;
}

interface UploadingFile {
  file: File;
  status: "pending" | "requesting" | "uploading" | "done" | "error";
  progress: number;
  fileId?: number;
  error?: string;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function UploadZone({ onUploadComplete }: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploads, setUploads] = useState<UploadingFile[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = useCallback(
    async (file: File) => {
      const uploadEntry: UploadingFile = {
        file,
        status: "requesting",
        progress: 10,
      };

      let idx = 0;
      setUploads((prev) => {
        idx = prev.length;
        return [...prev, uploadEntry];
      });

      try {
        // Step 1: Request presigned URL
        const { file_id, presigned_post } = await requestUpload(
          file.name,
          file.type || "application/octet-stream",
          file.size
        );

        setUploads((prev) =>
          prev.map((u, i) =>
            i === idx
              ? { ...u, status: "uploading", progress: 40, fileId: file_id }
              : u
          )
        );

        // Step 2: Upload directly to S3
        await uploadToS3(presigned_post, file);

        // Step 3: Confirm upload with backend (single-use token)
        await confirmUpload(file_id);

        setUploads((prev) =>
          prev.map((u, i) =>
            i === idx ? { ...u, status: "done", progress: 100 } : u
          )
        );

        toast.success(`${file.name} uploaded successfully`);
        onUploadComplete();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Upload failed";
        setUploads((prev) =>
          prev.map((u, i) =>
            i === idx ? { ...u, status: "error", error: message } : u
          )
        );
        toast.error(`Failed to upload ${file.name}: ${message}`);
      }
    },
    [onUploadComplete]
  );

  const handleFiles = useCallback(
    (files: FileList | File[]) => {
      Array.from(files).forEach((file) => processFile(file));
    },
    [processFile]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files.length > 0) {
        handleFiles(e.dataTransfer.files);
      }
    },
    [handleFiles]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const removeUpload = (index: number) => {
    setUploads((prev) => prev.filter((_, i) => i !== index));
  };

  const activeUploads = uploads.filter(
    (u) => u.status !== "done" && u.status !== "error"
  );
  const completedUploads = uploads.filter(
    (u) => u.status === "done" || u.status === "error"
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Drop Zone */}
      <div
        role="button"
        tabIndex={0}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={cn(
          "relative flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 transition-all cursor-pointer",
          isDragging
            ? "border-primary bg-primary/5 scale-[1.01]"
            : "border-border hover:border-primary/50 hover:bg-muted/50"
        )}
      >
        <div
          className={cn(
            "flex h-12 w-12 items-center justify-center rounded-full transition-colors",
            isDragging ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
          )}
        >
          <Upload className="h-6 w-6" />
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-sm font-medium text-foreground">
            {isDragging ? "Drop files here" : "Drag & drop files, or click to browse"}
          </p>
          <p className="text-xs text-muted-foreground">
            Files are scanned for malware before being made available
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = "";
          }}
          aria-label="Upload files"
        />
      </div>

      {/* Active Uploads */}
      {activeUploads.length > 0 && (
        <div className="flex flex-col gap-2">
          {uploads
            .filter((u) => u.status !== "done" && u.status !== "error")
            .map((upload, _i) => {
              const originalIdx = uploads.indexOf(upload);
              return (
                <div
                  key={`${upload.file.name}-${originalIdx}`}
                  className="flex items-center gap-3 rounded-md border border-border bg-card p-3"
                >
                  <FileIcon className="h-4 w-4 shrink-0 text-primary" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {upload.file.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatFileSize(upload.file.size)}
                      </span>
                    </div>
                    <Progress value={upload.progress} className="h-1.5" />
                    <span className="text-xs text-muted-foreground capitalize">
                      {upload.status === "requesting"
                        ? "Preparing upload..."
                        : "Uploading to storage..."}
                    </span>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* Completed / Failed */}
      {completedUploads.length > 0 && (
        <div className="flex flex-col gap-2">
          {completedUploads.map((upload, _i) => {
            const originalIdx = uploads.indexOf(upload);
            return (
              <div
                key={`${upload.file.name}-${originalIdx}`}
                className={cn(
                  "flex items-center gap-3 rounded-md border p-3",
                  upload.status === "done"
                    ? "border-success/30 bg-success/5"
                    : "border-destructive/30 bg-destructive/5"
                )}
              >
                {upload.status === "done" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
                )}
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">
                    {upload.file.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {upload.status === "done"
                      ? `Uploaded -- pending scan`
                      : upload.error || "Upload failed"}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={() => removeUpload(originalIdx)}
                  aria-label="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
