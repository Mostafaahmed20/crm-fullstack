import { API_URL, IS_PROD, getAuthHeaders, handleResponse } from "./http";

import type { BoardRole } from "./http";
import type { Card, Checklist, LabelColor } from "./boardTypes";

export const LABEL_COLORS: { color: LabelColor; name: string; bg: string; bgLight: string }[] = [
  { color: "green", name: "Green", bg: "#61BD4F", bgLight: "#61BD4F33" },
  { color: "yellow", name: "Yellow", bg: "#F2D600", bgLight: "#F2D60033" },
  { color: "orange", name: "Orange", bg: "#FF9F1A", bgLight: "#FF9F1A33" },
  { color: "red", name: "Red", bg: "#EB5A46", bgLight: "#EB5A4633" },
  { color: "purple", name: "Purple", bg: "#C377E0", bgLight: "#C377E033" },
  { color: "blue", name: "Blue", bg: "#0079BF", bgLight: "#0079BF33" },
  { color: "sky", name: "Sky", bg: "#00C2E0", bgLight: "#00C2E033" },
  { color: "lime", name: "Lime", bg: "#51E898", bgLight: "#51E89833" },
  { color: "pink", name: "Pink", bg: "#FF78CB", bgLight: "#FF78CB33" },
  { color: "black", name: "Black", bg: "#344563", bgLight: "#34456333" },
];

export const TRAVEL_TICKET_STATUSES = [
  "New",
  "In Progress",
  "Pending Supplier",
  "Pending Client",
  "Completed",
  "Closed",
  "Cancelled",
  // Legacy statuses for older cards
  "Requested",
  "Quoted",
  "Optioned",
  "Confirmed",
  "Reconfirmed",
  "In-house",
];

export const TRAVEL_PAYMENT_STATUSES = [
  "Not required",
  "Pending",
  "Partially paid",
  "Paid",
];

export function getLabelColor(color: LabelColor) {
  return LABEL_COLORS.find((l) => l.color === color) || LABEL_COLORS[0];
}

export function getDueDateStatus(dueDate: string, dueComplete?: boolean): "overdue" | "soon" | "complete" | "default" {
  if (dueComplete) return "complete";
  
  const due = new Date(dueDate);
  const now = new Date();
  const diffHours = (due.getTime() - now.getTime()) / (1000 * 60 * 60);
  
  if (diffHours < 0) return "overdue";
  if (diffHours < 24) return "soon";
  return "default";
}

export function formatDueDate(dueDate: string): string {
  const date = new Date(dueDate);
  const now = new Date();
  const isThisYear = date.getFullYear() === now.getFullYear();
  
  const options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    ...(isThisYear ? {} : { year: "numeric" }),
  };
  
  return date.toLocaleDateString("en-US", options);
}

export function getChecklistProgress(checklists: Checklist[]): { completed: number; total: number; percentage: number } {
  let completed = 0;
  let total = 0;

  checklists.forEach((checklist) => {
    checklist.items.forEach((item) => {
      total++;
      if (item.completed) completed++;
    });
  });

  return {
    completed,
    total,
    percentage: total > 0 ? Math.round((completed / total) * 100) : 0,
  };
}

// Permission utilities
const ROLE_HIERARCHY: Record<BoardRole, number> = {
  admin: 4,
  member: 3,
  guest: 2,
  observer: 1,
};

export function hasMinRole(userRole: BoardRole | undefined, minRole: BoardRole): boolean {
  if (!userRole) return false;
  return (ROLE_HIERARCHY[userRole] || 0) >= (ROLE_HIERARCHY[minRole] || 0);
}

export function canManageMembers(role?: BoardRole): boolean {
  return role === "admin";
}

export function canEditBoard(role?: BoardRole): boolean {
  return role === "admin";
}

export function canDeleteBoard(role?: BoardRole): boolean {
  return role === "admin";
}

export function canCreateList(role?: BoardRole): boolean {
  return hasMinRole(role, "member");
}

export function canEditList(role?: BoardRole): boolean {
  return hasMinRole(role, "member");
}

export function canDeleteList(role?: BoardRole): boolean {
  return hasMinRole(role, "member");
}

export function canCreateCard(role?: BoardRole): boolean {
  return hasMinRole(role, "guest");
}

export function canEditCard(role?: BoardRole): boolean {
  return hasMinRole(role, "guest");
}

export function canDeleteCard(role?: BoardRole, card?: Card, currentUserId?: string): boolean {
  void card;
  void currentUserId;
  return role === "admin";
}

export function canComment(role?: BoardRole): boolean {
  return hasMinRole(role, "guest");
}

export function canDragCards(role?: BoardRole): boolean {
  return hasMinRole(role, "member");
}

export function canManageCardMembers(role?: BoardRole): boolean {
  return hasMinRole(role, "member");
}

export function getRoleBadgeColor(role: BoardRole): string {
  switch (role) {
    case "admin": return "#6366F1";   // Indigo
    case "member": return "#10B981";  // Emerald
    case "guest": return "#F59E0B";   // Amber
    case "observer": return "#64748B"; // Slate
  }
}

export function getRoleLabel(role: BoardRole): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

// Notification Types
