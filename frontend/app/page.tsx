"use client";

import { useState, useCallback } from "react";
import { DashboardHeader } from "@/components/dashboard-header";
import { UploadZone } from "@/components/upload-zone";
import { FileList } from "@/components/file-list";

export default function DashboardPage() {
  const [refreshKey, setRefreshKey] = useState(0);

  const handleUploadComplete = useCallback(() => {
    setRefreshKey((prev) => prev + 1);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <DashboardHeader />

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-8">
        {/* Upload Section */}
        <section aria-label="Upload files">
          <div className="flex flex-col gap-2 mb-4">
            <h2 className="text-base font-semibold text-foreground">
              Upload Files
            </h2>
            <p className="text-sm text-muted-foreground">
              Files are automatically scanned for malware after upload. Only
              verified files can be downloaded or previewed.
            </p>
          </div>
          <UploadZone onUploadComplete={handleUploadComplete} />
        </section>

        {/* File List Section */}
        <section aria-label="File library">
          <div className="flex flex-col gap-2 mb-4">
            <h2 className="text-base font-semibold text-foreground">
              File Library
            </h2>
            <p className="text-sm text-muted-foreground">
              Browse, search, and manage your uploaded files. Scan statuses
              refresh automatically.
            </p>
          </div>
          <FileList refreshKey={refreshKey} />
        </section>
      </main>
    </div>
  );
}
