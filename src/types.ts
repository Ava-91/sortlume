export type FileEntry = { name: string; path: string; extension: string; size: number; modified: number };
export type PlannedMove = { root: string; source: string; destination: string; file_name: string; category: string; size: number; conflict: boolean };
export type Operation = { id: number; source: string; destination: string; file_name: string; status: string; created_at: string };
export type ScanResult = { folder: string; files: FileEntry[]; total_size: number };
export type OrganizingRule = { name: string; extensions: string[]; priority: number };
