"use client";

import { useState } from "react";
import {
  Download,
  Eye,
  Search,
  ShieldCheck,
  ShieldAlert,
  Clock,
  FileIcon,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import useSWR from "swr";
import { cn } from "@/lib/utils";
import { searchFiles, getDownloadUrl, getPreviewUrl } from "@/lib/api";
import type { FileRecord, ScanStatus } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

interface FileListProps {
  refreshKey: number;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function ScanStatusBadge({ status }: { status: ScanStatus }) {
  switch (status) {
    case "VERIFIED":
      return (
        <Badge className="bg-success/15 text-success border-success/25 hover:bg-success/20">
          <ShieldCheck className="h-3 w-3" />
          Verified
        </Badge>
      );
    case "MALICIOUS":
      return (
        <Badge className="bg-destructive/15 text-destructive border-destructive/25 hover:bg-destructive/20">
          <ShieldAlert className="h-3 w-3" />
          Malicious
        </Badge>
      );
    case "PENDING_SCAN":
      return (
        <Badge className="bg-warning/15 text-warning border-warning/25 hover:bg-warning/20">
          <Clock className="h-3 w-3" />
          Pending Scan
        </Badge>
      );
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

function getFileExtension(filename: string): string {
  const ext = filename.split(".").pop()?.toUpperCase() || "";
  return ext.length > 5 ? ext.slice(0, 5) : ext;
}

export function FileList({ refreshKey }: FileListProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [debounceTimer, setDebounceTimer] = useState<NodeJS.Timeout | null>(
    null
  );

  const { data: files, isLoading } = useSWR(
    ["files", debouncedQuery, refreshKey],
    () => searchFiles(debouncedQuery || undefined),
    {
      refreshInterval: 5000, // Poll for scan status updates
      revalidateOnFocus: true,
    }
  );

  const handleSearchChange = (value: string) => {
    setQuery(value);
    if (debounceTimer) clearTimeout(debounceTimer);
    const timer = setTimeout(() => {
      setDebouncedQuery(value);
    }, 300);
    setDebounceTimer(timer);
  };

  const handleDownload = async (file: FileRecord) => {
    if (file.scan_status !== "VERIFIED") {
      toast.error("Only verified files can be downloaded");
      return;
    }
    try {
      const { url, filename } = await getDownloadUrl(file.id);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Download failed"
      );
    }
  };

  const handlePreview = async (file: FileRecord) => {
    if (file.scan_status !== "VERIFIED") {
      toast.error("Only verified files can be previewed");
      return;
    }
    try {
      const { url } = await getPreviewUrl(file.id);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Preview failed"
      );
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Search Bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Search files by name..."
          className="pl-9"
          aria-label="Search files"
        />
      </div>

      {/* File Table */}
      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-[40%]">File</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Uploaded</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-8 w-8 rounded" />
                      <Skeleton className="h-4 w-40" />
                    </div>
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-20" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-14" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-4 w-20" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="ml-auto h-8 w-20" />
                  </TableCell>
                </TableRow>
              ))
            ) : files && files.length > 0 ? (
              files.map((file) => (
                <TableRow key={file.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-muted">
                        <FileIcon className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium text-foreground">
                          {file.filename}
                        </span>
                        <span className="text-xs text-muted-foreground font-mono">
                          {getFileExtension(file.filename)}
                        </span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <ScanStatusBadge status={file.scan_status} />
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-muted-foreground">
                      {formatFileSize(file.file_size)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm text-muted-foreground">
                      {formatDistanceToNow(new Date(file.created_at), {
                        addSuffix: true,
                      })}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className={cn(
                          "h-8 w-8",
                          file.scan_status !== "VERIFIED" &&
                            "opacity-40 cursor-not-allowed"
                        )}
                        onClick={() => handlePreview(file)}
                        disabled={file.scan_status !== "VERIFIED"}
                        aria-label={`Preview ${file.filename}`}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={cn(
                          "h-8 w-8",
                          file.scan_status !== "VERIFIED" &&
                            "opacity-40 cursor-not-allowed"
                        )}
                        onClick={() => handleDownload(file)}
                        disabled={file.scan_status !== "VERIFIED"}
                        aria-label={`Download ${file.filename}`}
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={5}>
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                      <FileIcon className="h-6 w-6 text-muted-foreground" />
                    </div>
                    <p className="mt-3 text-sm font-medium text-foreground">
                      {query ? "No files match your search" : "No files uploaded yet"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {query
                        ? "Try a different search term"
                        : "Upload your first file to get started"}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>

        {/* Footer with file count */}
        {files && files.length > 0 && (
          <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
            <span className="text-xs text-muted-foreground">
              {files.length} file{files.length !== 1 ? "s" : ""}
            </span>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                {files.filter((f) => f.scan_status === "VERIFIED").length}{" "}
                verified
              </span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                {files.filter((f) => f.scan_status === "PENDING_SCAN").length}{" "}
                pending
              </span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
                {files.filter((f) => f.scan_status === "MALICIOUS").length}{" "}
                flagged
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
