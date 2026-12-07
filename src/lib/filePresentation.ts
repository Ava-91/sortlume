import { File, FileArchive, FileText, Image, Music2, Video } from "lucide-react";

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1_073_741_824) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
}

export function iconForExtension(extension: string) {
  const normalized = extension.toLowerCase();
  if (["jpg", "jpeg", "png", "gif", "webp", "svg", "heic", "bmp"].includes(normalized)) return Image;
  if (["mp3", "wav", "flac", "m4a", "ogg"].includes(normalized)) return Music2;
  if (["mp4", "mov", "mkv", "avi", "webm"].includes(normalized)) return Video;
  if (["pdf", "doc", "docx", "txt", "md", "rtf", "odt"].includes(normalized)) return FileText;
  if (["zip", "rar", "7z", "tar", "gz"].includes(normalized)) return FileArchive;
  return File;
}
