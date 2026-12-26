"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Pencil, Plus, RotateCw, Send, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Toast } from "@/components/ui/toast";
import { WorkspaceLayout } from "@/components/workspace-layout";
import { useCrmSession } from "@/components/crm-session";
import { useApiMutationVersion } from '@/hooks/use-api-mutation-version';
import type { BranchOption } from "@/lib/crm-access";
import { request } from "@/lib/crm-api";
import { formatVndAmount } from "@/lib/currency";

type PlanMetric = {
  id: string;
  name: string;
  unit: string;
  target: number;
};

type PlanApproval = {
  id: string;
  version: number;
  decision: "APPROVED" | "REJECTED";
  reason: string | null;
  createdAt: string;
  reviewer: { id: string; username: string; displayName: string };
};

type Plan = {
  id: string;
  name: string;
  description: string | null;
  createdById: string;
  createdBy: { id: string; username: string; displayName: string };
  branches: Pick<BranchOption, "id" | "code" | "name">[];
  periodStart: string;
  periodEnd: string;
  status: "DRAFT" | "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "ARCHIVED";
  approvalVersion: number;
  createdAt: string;
  metrics: PlanMetric[];
  approvals: PlanApproval[];
};

type PlanTaskAssignee = {
  id: string;
  username: string;
  displayName: string;
  planIds: string[];
};

type CatalogItem = {
  id: string;
  name: string;
  unit: string;
  isActive: boolean;
};
type MetricDraft = { catalogId: string; target: string };
type ApprovalDecision = "APPROVED" | "REJECTED";

const emptyMetric = (): MetricDraft => ({ catalogId: "", target: "" });
const ALL_PLAN_FILTER_VALUE = "__all_plans__";

const statusLabels: Record<string, string> = {
  DRAFT: "Bản nháp",
  PENDING_APPROVAL: "Chờ duyệt",
  ACTIVE: "Đang thực hiện",
  REJECTED: "Bị từ chối",
  ARCHIVED: "Đã lưu trữ",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(value));
}

function dateInputValue(value: string) {
  return value.slice(0, 10);
}

function dateStartIso(value: string) {
  return new Date(`${value}T00:00:00.000Z`).toISOString();
}

function isVndUnit(unit: string) {
  return unit.trim().toUpperCase() === "VND";
}

function formatTarget(value: number, unit?: string) {
  if (unit && isVndUnit(unit)) return formatVndAmount(value, false);
  return value.toLocaleString("vi-VN", { maximumFractionDigits: 3 });
}

function sortPlans(plans: Plan[]) {
  return [...plans].sort(
    (a, b) =>
      b.periodStart.localeCompare(a.periodStart) || b.id.localeCompare(a.id),
  );
}

function useDelayedLoading(isLoading: boolean) {
  const [visible, setVisible] = useState(false);
  const visibleSince = useRef(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isLoading && !visible) {
      timer = setTimeout(() => {
        visibleSince.current = Date.now();
        setVisible(true);
      }, 300);
    } else if (!isLoading && visible) {
      timer = setTimeout(
        () => setVisible(false),
        Math.max(0, 500 - (Date.now() - visibleSince.current)),
      );
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isLoading, visible]);

  return visible;
}

export function PlansPage() {
  const { session, staff, can } = useCrmSession();
  const apiMutationVersion = useApiMutationVersion();
  const canReadPlans = can("plans.read");
  const canManagePlans = can("plans.manage");
  const canApprovePlans = can("plans.approve");
  const canApproveOwnPlans = Boolean(
    staff?.roles.some(
      (role) => ["ADMIN", "OPERATOR"].includes(role.key) && role.scope.global,
    ),
  );
  const canManageCatalog = Boolean(
    can("plans.catalog.manage") &&
    staff?.roles.some(
      (role) => ["ADMIN", "OPERATOR"].includes(role.key) && role.scope.global,
    ),
  );
  const canDeletePlans = Boolean(
    staff?.roles.some(
      (role) => ["ADMIN", "OPERATOR"].includes(role.key) && role.scope.global,
    ),
  );
  const canReadBranches = can("branches.read");
  const canReadTasks = can("tasks.read");
  const canManageBranches = can("branches.manage");
  const hasGlobalAdminAccess = Boolean(
    staff?.roles.some(
      (role) => ["ADMIN", "OPERATOR"].includes(role.key) && role.scope.global,
    ),
  );
  const showPlanBranchFilter = hasGlobalAdminAccess;
  const showPlanAssigneeFilter =
    hasGlobalAdminAccess || Boolean(staff?.roles.some((role) => role.key === "MANAGE"));
  const accessToken = session?.accessToken;
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [requestedPlanId, setRequestedPlanId] = useState<string | null>(null);
  const [mobilePlanDetailOpen, setMobilePlanDetailOpen] = useState(false);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [plansError, setPlansError] = useState("");
  const [plansRequestVersion, setPlansRequestVersion] = useState(0);
  const [planSearch, setPlanSearch] = useState("");
  const [planAssigneeFilter, setPlanAssigneeFilter] = useState(ALL_PLAN_FILTER_VALUE);
  const [planBranchFilter, setPlanBranchFilter] = useState(ALL_PLAN_FILTER_VALUE);
  const [planPeriodStartFilter, setPlanPeriodStartFilter] = useState("");
  const [planPeriodEndFilter, setPlanPeriodEndFilter] = useState("");
  const [taskAssignees, setTaskAssignees] = useState<PlanTaskAssignee[]>([]);
  const [loadingTaskAssignees, setLoadingTaskAssignees] = useState(false);
  const [taskAssigneesError, setTaskAssigneesError] = useState("");
  const [taskAssigneesRequestVersion, setTaskAssigneesRequestVersion] = useState(0);
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [catalogRequestVersion, setCatalogRequestVersion] = useState(0);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [branchesError, setBranchesError] = useState("");
  const [branchesRequestVersion, setBranchesRequestVersion] = useState(0);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [approvalDialogOpen, setApprovalDialogOpen] = useState(false);
  const [approvalDecision, setApprovalDecision] =
    useState<ApprovalDecision | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [approvalSubmitting, setApprovalSubmitting] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [createError, setCreateError] = useState("");
  const [editError, setEditError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [approvalError, setApprovalError] = useState("");
  const [approvalReason, setApprovalReason] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [branchId, setBranchId] = useState("");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [metrics, setMetrics] = useState<MetricDraft[]>([emptyMetric()]);
  const [editPeriodStart, setEditPeriodStart] = useState("");
  const [editPeriodEnd, setEditPeriodEnd] = useState("");
  const [editBranchIds, setEditBranchIds] = useState<string[]>([]);
  const [branchToAdd, setBranchToAdd] = useState("");
  const mobilePlanDetailTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mobilePlanDetailCloseRef = useRef<HTMLButtonElement | null>(null);

  const activeBranches = useMemo(
    () => branches.filter((branch) => branch.status === "ACTIVE"),
    [branches],
  );
  const activeCatalogItems = useMemo(
    () => catalogItems.filter((item) => item.isActive),
    [catalogItems],
  );
  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId) ?? null;
  const canEditSelectedPlan = Boolean(selectedPlan && (
    canManagePlans ||
    selectedPlan.createdById === staff?.id ||
    staff?.roles.some((role) => ['ADMIN', 'OPERATOR'].includes(role.key) && role.scope.global)
  ) && (selectedPlan.status !== 'PENDING_APPROVAL' || selectedPlan.createdById === staff?.id ||
    staff?.roles.some((role) => ['ADMIN', 'OPERATOR'].includes(role.key) && role.scope.global)));
  const planBranches = useMemo(() => {
    const uniqueBranches = new Map<string, Pick<BranchOption, "id" | "code" | "name">>();
    for (const plan of plans) {
      for (const branch of plan.branches) uniqueBranches.set(branch.id, branch);
    }
    return [...uniqueBranches.values()].sort((left, right) =>
      left.name.localeCompare(right.name, "vi"),
    );
  }, [plans]);
  const selectedBranchLabel =
    planBranchFilter === ALL_PLAN_FILTER_VALUE
      ? "Tất cả chi nhánh"
      : planBranches.find((branch) => branch.id === planBranchFilter)?.name ??
        "Chi nhánh không còn khả dụng";
  const invalidPlanPeriodRange = Boolean(
    planPeriodStartFilter &&
    planPeriodEndFilter &&
    planPeriodStartFilter > planPeriodEndFilter,
  );
  const filteredPlans = useMemo(() => {
    if (invalidPlanPeriodRange) return [];
    const normalizedSearch = planSearch.trim().toLocaleLowerCase("vi");
    const selectedAssignee = taskAssignees.find(
      (assignee) => assignee.id === planAssigneeFilter,
    );
    return plans.filter((plan) =>
      (!normalizedSearch || plan.name.toLocaleLowerCase("vi").includes(normalizedSearch)) &&
      (!showPlanAssigneeFilter ||
        planAssigneeFilter === ALL_PLAN_FILTER_VALUE ||
        Boolean(selectedAssignee?.planIds.includes(plan.id))) &&
      (!showPlanBranchFilter ||
        planBranchFilter === ALL_PLAN_FILTER_VALUE ||
        plan.branches.some((branch) => branch.id === planBranchFilter)) &&
      (!planPeriodStartFilter || plan.periodEnd.slice(0, 10) >= planPeriodStartFilter) &&
      (!planPeriodEndFilter || plan.periodStart.slice(0, 10) <= planPeriodEndFilter),
    );
  }, [
    invalidPlanPeriodRange,
    planAssigneeFilter,
    planBranchFilter,
    planPeriodEndFilter,
    planPeriodStartFilter,
    planSearch,
    plans,
    showPlanAssigneeFilter,
    showPlanBranchFilter,
    taskAssignees,
  ]);
  const selectedBranchIds =
    selectedPlan?.branches.map((branch) => branch.id) ?? [];
  const addableBranches = activeBranches.filter(
    (branch) => !editBranchIds.includes(branch.id),
  );
  const showPlanSkeleton = useDelayedLoading(loadingPlans);

  useEffect(() => {
    if (filteredPlans.length === 0) {
      if (selectedPlanId) setSelectedPlanId(null);
      return;
    }
    if (!filteredPlans.some((plan) => plan.id === selectedPlanId)) {
      setSelectedPlanId(filteredPlans[0].id);
    }
  }, [filteredPlans, selectedPlanId]);

  useEffect(() => {
    setRequestedPlanId(new URLSearchParams(window.location.search).get("planId"));
  }, []);

  useEffect(() => {
    let active = true;
    setPlansError("");
    if (!accessToken || !canReadPlans) {
      setPlans([]);
      setSelectedPlanId(null);
      setLoadingPlans(false);
      return () => {
        active = false;
      };
    }

    setLoadingPlans(true);
    void request<Plan[]>("/plans?take=100", {}, accessToken)
      .then((nextPlans) => {
        if (!active) return;
        const sortedPlans = sortPlans(nextPlans);
        setPlans(sortedPlans);
        setSelectedPlanId((current) => sortedPlans.some((plan) => plan.id === current) ? current : sortedPlans[0]?.id ?? null);
      })
      .catch((cause: unknown) => {
        if (active) {
          setPlansError(
            cause instanceof Error
              ? cause.message
              : "Không thể tải danh sách kế hoạch.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingPlans(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, apiMutationVersion, canReadPlans, plansRequestVersion]);

  useEffect(() => {
    let active = true;
    setTaskAssigneesError("");
    if (
      !accessToken ||
      !canReadPlans ||
      !showPlanAssigneeFilter ||
      !canReadTasks
    ) {
      setLoadingTaskAssignees(false);
      return () => {
        active = false;
      };
    }

    setLoadingTaskAssignees(true);
    void request<PlanTaskAssignee[]>("/plans/task-assignees", {}, accessToken)
      .then((nextAssignees) => {
        if (active) setTaskAssignees(nextAssignees);
      })
      .catch((cause) => {
        if (active) {
          setTaskAssigneesError(
            cause instanceof Error
              ? cause.message
              : "Không thể tải danh sách người thực hiện.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingTaskAssignees(false);
      });

    return () => {
      active = false;
    };
  }, [
    accessToken,
    apiMutationVersion,
    canReadPlans,
    canReadTasks,
    showPlanAssigneeFilter,
    taskAssigneesRequestVersion,
  ]);

  useEffect(() => {
    if (requestedPlanId && plans.some((plan) => plan.id === requestedPlanId)) {
      setSelectedPlanId(requestedPlanId);
    }
  }, [plans, requestedPlanId]);

  useEffect(() => {
    if (!mobilePlanDetailOpen) return;

    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('[data-slot="dialog-content"]')) return;
      if (event.key === "Escape") {
        setMobilePlanDetailOpen(false);
        return;
      }
      if (event.key !== "Tab") return;

      const dialog = document.querySelector<HTMLElement>(
        "[data-plan-detail-dialog]",
      );
      const focusable = dialog?.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const handleResize = () => {
      if (window.matchMedia("(min-width: 1024px)").matches) {
        setMobilePlanDetailOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    mobilePlanDetailCloseRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
      document.body.style.overflow = previousBodyOverflow;
      mobilePlanDetailTriggerRef.current?.focus();
      mobilePlanDetailTriggerRef.current = null;
    };
  }, [mobilePlanDetailOpen]);

  useEffect(() => {
    if (mobilePlanDetailOpen && !selectedPlan) {
      setMobilePlanDetailOpen(false);
    }
  }, [mobilePlanDetailOpen, selectedPlan]);

  useEffect(() => {
    let active = true;
    setCatalogError("");
    if (!accessToken || !canReadPlans) {
      setLoadingCatalog(false);
      return () => {
        active = false;
      };
    }

    setLoadingCatalog(true);
    void request<CatalogItem[]>("/plans/metric-catalog", {}, accessToken)
      .then((items) => {
        if (active) setCatalogItems(items);
      })
      .catch((cause: unknown) => {
        if (active) {
          setCatalogError(
            cause instanceof Error
              ? cause.message
              : "Không thể tải danh mục KPI.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, apiMutationVersion, canReadPlans, catalogRequestVersion]);

  useEffect(() => {
    if (!accessToken || !canReadBranches) {
      setBranches([]);
      setBranchId("");
      setBranchesError("");
      setLoadingBranches(false);
      return;
    }

    let active = true;
    setBranches([]);
    setBranchId("");
    setLoadingBranches(true);
    setBranchesError("");
    void request<BranchOption[]>("/access/branches", {}, accessToken)
      .then((nextBranches) => {
        if (!active) return;
        setBranches(nextBranches);
        setBranchId((current) =>
          nextBranches.some(
            (branch) => branch.id === current && branch.status === "ACTIVE",
          )
            ? current
            : (nextBranches.find((branch) => branch.status === "ACTIVE")?.id ??
              ""),
        );
      })
      .catch((cause: unknown) => {
        if (active) {
          setBranchesError(
            cause instanceof Error
              ? cause.message
              : "Không thể tải danh sách chi nhánh.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingBranches(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, apiMutationVersion, branchesRequestVersion, canReadBranches]);

  function updateMetric(
    index: number,
    field: keyof MetricDraft,
    value: string,
  ) {
    setMetrics((current) =>
      current.map((metric, metricIndex) =>
        metricIndex === index ? { ...metric, [field]: value } : metric,
      ),
    );
  }

  function resetForm() {
    setName("");
    setDescription("");
    setPeriodStart("");
    setPeriodEnd("");
    setMetrics([emptyMetric()]);
    setCreateError("");
  }

  function openEditDialog(plan: Plan) {
    setEditPeriodStart(dateInputValue(plan.periodStart));
    setEditPeriodEnd(dateInputValue(plan.periodEnd));
    setEditBranchIds(plan.branches.map((branch) => branch.id));
    setBranchToAdd("");
    setEditError("");
    setEditDialogOpen(true);
  }

  async function updatePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || !selectedPlan) {
      setEditError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
      return;
    }
    if (
      !editPeriodStart ||
      !editPeriodEnd ||
      editPeriodStart >= editPeriodEnd
    ) {
      setEditError("Ngày kết thúc phải sau ngày bắt đầu.");
      return;
    }

    const currentBranchIds = selectedPlan.branches.map((branch) => branch.id);
    const addBranchIds = editBranchIds.filter(
      (id) => !currentBranchIds.includes(id),
    );
    const removeBranchIds = currentBranchIds.filter(
      (id) => !editBranchIds.includes(id),
    );
    setEditing(true);
    setEditError("");
    try {
      const updated = await request<Plan>(
        `/plans/${selectedPlan.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            periodStart: dateStartIso(editPeriodStart),
            periodEnd: dateStartIso(editPeriodEnd),
            addBranchIds,
            removeBranchIds,
          }),
        },
        accessToken,
      );
      setPlans((current) =>
        sortPlans(
          current.map((plan) => (plan.id === updated.id ? updated : plan)),
        ),
      );
      setSelectedPlanId(updated.id);
      setNotice("Đã cập nhật kế hoạch.");
      setEditDialogOpen(false);
    } catch (cause) {
      setEditError(
        cause instanceof Error ? cause.message : "Không thể cập nhật kế hoạch.",
      );
    } finally {
      setEditing(false);
    }
  }

  async function deletePlan() {
    if (!accessToken || !selectedPlan || !canDeletePlans) {
      setDeleteError(
        "Chỉ quản trị viên hoặc vận hành hệ thống toàn hệ thống mới được phép xóa kế hoạch.",
      );
      return;
    }

    const deletedPlanId = selectedPlan.id;
    setDeleting(true);
    setDeleteError("");
    try {
      await request<{ id: string; deletedAt: string }>(
        `/plans/${deletedPlanId}`,
        {
          method: "DELETE",
        },
        accessToken,
      );
      const remaining = sortPlans(
        plans.filter((plan) => plan.id !== deletedPlanId),
      );
      setPlans(remaining);
      setSelectedPlanId((currentSelectedId) =>
        currentSelectedId === deletedPlanId
          ? (remaining[0]?.id ?? null)
          : currentSelectedId,
      );
      setNotice("Đã xóa kế hoạch.");
      setDeleteDialogOpen(false);
    } catch (cause) {
      setDeleteError(
        cause instanceof Error ? cause.message : "Không thể xóa kế hoạch.",
      );
    } finally {
      setDeleting(false);
    }
  }

  async function submitPlanForApproval(plan: Plan) {
    if (!accessToken || !canManagePlans) return;
    setApprovalSubmitting(true);
    setApprovalError("");
    try {
      const updated = await request<Plan>(
        `/plans/${plan.id}/submissions`,
        { method: "POST" },
        accessToken,
      );
      setPlans((current) =>
        sortPlans(
          current.map((item) => (item.id === updated.id ? updated : item)),
        ),
      );
      setSelectedPlanId(updated.id);
      setNotice("Đã gửi kế hoạch để phê duyệt.");
    } catch (cause) {
      setApprovalError(
        cause instanceof Error
          ? cause.message
          : "Không thể gửi kế hoạch để phê duyệt.",
      );
    } finally {
      setApprovalSubmitting(false);
    }
  }

  async function reviewPlan(decision: ApprovalDecision, reason = "") {
    if (!accessToken || !selectedPlan || !canApprovePlans) return;
    setApprovalSubmitting(true);
    setApprovalError("");
    try {
      const updated = await request<Plan>(
        `/plans/${selectedPlan.id}/approvals`,
        {
          method: "POST",
          body: JSON.stringify({
            decision,
            ...(reason.trim() ? { reason: reason.trim() } : {}),
          }),
        },
        accessToken,
      );
      setPlans((current) =>
        sortPlans(
          current.map((item) => (item.id === updated.id ? updated : item)),
        ),
      );
      setSelectedPlanId(updated.id);
      setNotice(
        decision === "APPROVED" ? "Đã duyệt kế hoạch." : "Đã từ chối kế hoạch.",
      );
      setApprovalDialogOpen(false);
      setApprovalDecision(null);
      setApprovalReason("");
    } catch (cause) {
      setApprovalError(
        cause instanceof Error
          ? cause.message
          : "Không thể cập nhật quyết định phê duyệt.",
      );
    } finally {
      setApprovalSubmitting(false);
    }
  }

  async function archivePlan(plan: Plan) {
    if (!accessToken || !canManagePlans || plan.status !== "ACTIVE") return;
    setArchiving(true);
    setApprovalError("");
    try {
      const updated = await request<Plan>(
        `/plans/${plan.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "ARCHIVED" }),
        },
        accessToken,
      );
      setPlans((current) =>
        sortPlans(
          current.map((item) => (item.id === updated.id ? updated : item)),
        ),
      );
      setNotice("Đã lưu trữ kế hoạch.");
    } catch (cause) {
      setApprovalError(
        cause instanceof Error ? cause.message : "Không thể lưu trữ kế hoạch.",
      );
    } finally {
      setArchiving(false);
    }
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) {
      setCreateError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
      return;
    }

    const normalizedMetrics = metrics.map((metric) => ({
      catalogId: metric.catalogId,
      target: Number(metric.target),
    }));

    if (name.trim().length < 2 || name.trim().length > 160) {
      setCreateError("Tên kế hoạch cần có từ 2 đến 160 ký tự.");
      return;
    }
    if (!branchId || !activeBranches.some((branch) => branch.id === branchId)) {
      setCreateError("Hãy chọn một chi nhánh đang hoạt động.");
      return;
    }
    if (periodStart >= periodEnd) {
      setCreateError("Ngày kết thúc phải sau ngày bắt đầu.");
      return;
    }
    if (
      new Set(normalizedMetrics.map((metric) => metric.catalogId)).size !==
      normalizedMetrics.length
    ) {
      setCreateError("Mỗi hạng mục chỉ được chọn một lần trong cùng kế hoạch.");
      return;
    }
    if (
      normalizedMetrics.some(
        (metric) =>
          !activeCatalogItems.some((item) => item.id === metric.catalogId),
      )
    ) {
      setCreateError("Hãy chọn hạng mục đang hoạt động trong danh mục KPI.");
      return;
    }
    if (
      normalizedMetrics.some(
        (metric) => !Number.isFinite(metric.target) || metric.target < 0,
      )
    ) {
      setCreateError("Chỉ tiêu phải là số không âm.");
      return;
    }

    setSubmitting(true);
    setCreateError("");
    try {
      const created = await request<Plan>(
        "/plans",
        {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || undefined,
            branchIds: [branchId],
            periodStart: dateStartIso(periodStart),
            periodEnd: dateStartIso(periodEnd),
            metrics: normalizedMetrics,
          }),
        },
        accessToken,
      );
      if (canReadPlans) {
        setPlans((current) =>
          sortPlans([
            created,
            ...current.filter((plan) => plan.id !== created.id),
          ]),
        );
        setSelectedPlanId(created.id);
      }
      setNotice("Đã tạo kế hoạch nháp.");
      setCreateDialogOpen(false);
      resetForm();
    } catch (cause) {
      setCreateError(
        cause instanceof Error ? cause.message : "Không thể tạo kế hoạch.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <WorkspaceLayout
      activeSection="plans"
      requiredPermission="plans.read"
    >
      <section className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">
              Kế hoạch &amp; chỉ tiêu
            </h1>
            <p className="text-sm text-muted-foreground">
              Theo dõi mục tiêu theo chi nhánh và kỳ.
            </p>
            {canManagePlans && !canReadBranches && (
              <p className="pt-1 text-sm text-amber-800" role="status">
                Cần quyền xem chi nhánh để chọn nơi tạo kế hoạch.
              </p>
            )}
            {canManagePlans &&
              canReadBranches &&
              !loadingBranches &&
              !branchesError &&
              activeBranches.length === 0 && (
                <p className="pt-1 text-sm text-amber-800" role="status">
                  {branches.length === 0
                    ? "Chưa có chi nhánh trong phạm vi được cấp."
                    : "Các chi nhánh trong phạm vi được cấp đều đang ngừng hoạt động."}{" "}
                  <Link
                    href="/branches"
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {canManageBranches
                      ? "Mở Quản lý chi nhánh"
                      : "Xem danh sách chi nhánh"}
                  </Link>
                </p>
              )}
            {branchesError && (
              <div
                className="flex flex-wrap items-center gap-2 pt-1"
                role="alert"
              >
                <p className="text-sm text-destructive">{branchesError}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setBranchesRequestVersion((version) => version + 1)
                  }
                >
                  <RotateCw data-icon="inline-start" />
                  Tải lại chi nhánh
                </Button>
              </div>
            )}
            {canManagePlans && catalogError && (
              <div
                className="flex flex-wrap items-center gap-2 pt-1"
                role="alert"
              >
                <p className="text-sm text-destructive">{catalogError}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setCatalogRequestVersion((version) => version + 1)
                  }
                >
                  <RotateCw data-icon="inline-start" />
                  Tải lại danh mục
                </Button>
              </div>
            )}
          </div>
          {canManagePlans && (
            <Dialog
              open={createDialogOpen}
              disablePointerDismissal
              onOpenChange={(open, details) => {
                if (open || details.reason === "close-press") {
                  setCreateDialogOpen(open);
                  if (!open) resetForm();
                }
              }}
            >
              <DialogTrigger
                render={
                  <Button
                    type="button"
                    disabled={
                      !canReadBranches ||
                      loadingBranches ||
                      Boolean(branchesError) ||
                      activeBranches.length === 0 ||
                      loadingCatalog ||
                      Boolean(catalogError) ||
                      activeCatalogItems.length === 0
                    }
                  >
                    <Plus data-icon="inline-start" />
                    Tạo kế hoạch
                  </Button>
                }
              />
              <DialogContent className="sm:max-w-2xl" closeLabel="Đóng">
                <DialogHeader className="pr-10">
                  <DialogTitle>Tạo kế hoạch nháp</DialogTitle>
                  <DialogDescription>
                    Nhập thông tin kỳ kế hoạch và các chỉ tiêu cần theo dõi.
                  </DialogDescription>
                </DialogHeader>
                {loadingCatalog && (
                  <p className="text-sm text-muted-foreground" role="status">
                    Đang tải danh mục hạng mục KPI…
                  </p>
                )}
                {catalogError && (
                  <div
                    className="flex flex-wrap items-center gap-2"
                    role="alert"
                  >
                    <p className="text-sm text-destructive">{catalogError}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setCatalogRequestVersion((version) => version + 1)
                      }
                    >
                      <RotateCw data-icon="inline-start" />
                      Tải lại
                    </Button>
                  </div>
                )}
                {!loadingCatalog &&
                  !catalogError &&
                  activeCatalogItems.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Chưa có hạng mục KPI đang hoạt động.{" "}
                      {canManageCatalog ? (
                        <a
                          className="font-medium text-foreground underline-offset-4 hover:underline"
                          href="/plans/catalog"
                        >
                          Mở danh mục để tạo mới.
                        </a>
                      ) : (
                        "Vui lòng liên hệ quản trị viên để bổ sung danh mục."
                      )}
                    </p>
                  )}
                {createError && (
                  <p
                    className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
                    role="alert"
                  >
                    {createError}
                  </p>
                )}
                <form
                  className="grid gap-4 sm:grid-cols-2"
                  onSubmit={(event) => {
                    void createPlan(event);
                  }}
                >
                  <div className="grid gap-2 sm:col-span-2">
                    <Label htmlFor="plan-name">Tên kế hoạch</Label>
                    <Input
                      id="plan-name"
                      autoFocus
                      className="bg-white"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      minLength={2}
                      maxLength={160}
                      required
                    />
                  </div>
                  <div className="grid gap-2 sm:col-span-2">
                    <Label htmlFor="plan-description">
                      Mô tả{" "}
                      <span className="text-muted-foreground">
                        (không bắt buộc)
                      </span>
                    </Label>
                    <Textarea
                      id="plan-description"
                      className="bg-white"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      maxLength={1000}
                    />
                  </div>
                  <div className="grid gap-2 sm:col-span-2">
                    <Label htmlFor="plan-branch">Chi nhánh</Label>
                    <Select
                      value={branchId}
                      onValueChange={(value) => setBranchId(value ?? "")}
                    >
                      <SelectTrigger
                        id="plan-branch"
                        className="w-full data-[size=default]:h-11 md:data-[size=default]:h-10 bg-card"
                      >
                        <SelectValue placeholder="Chọn chi nhánh">
                          {
                            activeBranches.find(
                              (branch) => branch.id === branchId,
                            )?.name
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {activeBranches.map((branch) => (
                          <SelectItem
                            key={branch.id}
                            value={branch.id}
                            className="mb-1"
                          >
                            {branch.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="plan-start">Ngày bắt đầu</Label>
                    <Input
                      id="plan-start"
                      type="date"
                      className="bg-card"
                      value={periodStart}
                      onChange={(event) => setPeriodStart(event.target.value)}
                      required
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="plan-end">Ngày kết thúc</Label>
                    <Input
                      id="plan-end"
                      type="date"
                      className="bg-card"
                      value={periodEnd}
                      onChange={(event) => setPeriodEnd(event.target.value)}
                      required
                    />
                  </div>
                  <div className="grid gap-3 sm:col-span-2">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold">Chỉ tiêu</h3>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          metrics.length >= 100 ||
                          metrics.length >= activeCatalogItems.length
                        }
                        onClick={() =>
                          setMetrics((current) => [...current, emptyMetric()])
                        }
                      >
                        <Plus data-icon="inline-start" />
                        Thêm chỉ tiêu
                      </Button>
                    </div>
                    {metrics.map((metric, index) => {
                      const chosenElsewhere = new Set(
                        metrics
                          .filter((_, metricIndex) => metricIndex !== index)
                          .map((item) => item.catalogId),
                      );
                      const availableCatalogItems = activeCatalogItems.filter(
                        (item) =>
                          item.id === metric.catalogId ||
                          !chosenElsewhere.has(item.id),
                      );
                      const chosenItem = activeCatalogItems.find(
                        (item) => item.id === metric.catalogId,
                      );
                      return (
                        <div
                          className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)_auto]"
                          key={index}
                        >
                          <div className="grid min-w-0 gap-2">
                            <Label htmlFor={`metric-catalog-${index}`}>
                              Hạng mục
                            </Label>
                            <Select
                              value={metric.catalogId}
                              onValueChange={(value) =>
                                updateMetric(index, "catalogId", value ?? "")
                              }
                            >
                              <SelectTrigger
                                id={`metric-catalog-${index}`}
                                className="w-full data-[size=default]:h-11 md:data-[size=default]:h-10 bg-card"
                                disabled={activeCatalogItems.length === 0}
                              >
                                <SelectValue placeholder="Chọn hạng mục">
                                  {chosenItem
                                    ? `${chosenItem.name} · ${chosenItem.unit}`
                                    : undefined}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {availableCatalogItems.map((item) => (
                                  <SelectItem key={item.id} value={item.id}>
                                    {item.name} · {item.unit}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="grid min-w-0 gap-2">
                            <Label htmlFor={`metric-target-${index}`}>
                              Mục tiêu{chosenItem && isVndUnit(chosenItem.unit) ? " (₫)" : ""}
                            </Label>
                            {chosenItem && isVndUnit(chosenItem.unit) ? (
                              <CurrencyInput
                                id={`metric-target-${index}`}
                                className="bg-card tabular-nums"
                                value={metric.target}
                                onValueChange={(value) =>
                                  updateMetric(index, "target", value)
                                }
                                required
                              />
                            ) : (
                              <Input
                                id={`metric-target-${index}`}
                                className="bg-card"
                                type="number"
                                min="0"
                                max="9999999999999"
                                step="0.001"
                                value={metric.target}
                                onChange={(event) =>
                                  updateMetric(
                                    index,
                                    "target",
                                    event.target.value,
                                  )
                                }
                                required
                              />
                            )}
                          </div>
                          <div className="flex items-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Xóa chỉ tiêu ${index + 1}`}
                              disabled={metrics.length === 1}
                              onClick={() =>
                                setMetrics((current) =>
                                  current.filter(
                                    (_, metricIndex) => metricIndex !== index,
                                  ),
                                )
                              }
                            >
                              <Trash2 aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-end sm:col-span-2">
                    <Button
                      type="submit"
                      disabled={
                        submitting ||
                        !branchId ||
                        !canManagePlans ||
                        loadingCatalog ||
                        Boolean(catalogError) ||
                        activeCatalogItems.length === 0
                      }
                    >
                      {submitting ? "Đang tạo…" : "Tạo kế hoạch"}
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          )}
        </div>

        {canEditSelectedPlan && selectedPlan && (
          <Dialog
            open={editDialogOpen}
            disablePointerDismissal
            onOpenChange={(open, details) => {
              if (open || details.reason === "close-press") {
                setEditDialogOpen(open);
                if (!open) setEditError("");
              }
            }}
          >
            <DialogContent className="sm:max-w-xl" closeLabel="Đóng">
              <DialogHeader className="pr-10">
                <DialogTitle>Chỉnh sửa kế hoạch</DialogTitle>
                <DialogDescription>{selectedPlan.name}</DialogDescription>
              </DialogHeader>
              {selectedPlan.status === "PENDING_APPROVAL" && (
                <p className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-200" role="status">
                  Lưu thay đổi sẽ rút kế hoạch khỏi hàng chờ duyệt và đưa về trạng thái nháp. Bạn cần gửi duyệt lại sau khi chỉnh sửa.
                </p>
              )}
              {editError && (
                <p
                  className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
                  role="alert"
                >
                  {editError}
                </p>
              )}
              <form
                className="grid gap-4 sm:grid-cols-2"
                onSubmit={(event) => {
                  void updatePlan(event);
                }}
              >
                <div className="grid gap-2">
                  <Label htmlFor="edit-plan-start">Ngày bắt đầu</Label>
                  <Input
                    id="edit-plan-start"
                    type="date"
                    className="bg-card"
                    value={editPeriodStart}
                    onChange={(event) => setEditPeriodStart(event.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="edit-plan-end">Ngày kết thúc</Label>
                  <Input
                    id="edit-plan-end"
                    type="date"
                    className="bg-card"
                    value={editPeriodEnd}
                    onChange={(event) => setEditPeriodEnd(event.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-2 sm:col-span-2">
                  <Label htmlFor="edit-plan-branch">Chi nhánh áp dụng</Label>
                  <div className="flex flex-wrap gap-2">
                    {editBranchIds.map((id) => {
                      const branch =
                        activeBranches.find((item) => item.id === id) ??
                        selectedPlan.branches.find((item) => item.id === id);
                      if (!branch) return null;
                      return (
                        <span
                          className="inline-flex min-w-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-sm"
                          key={id}
                        >
                          <span
                            className="max-w-64 truncate"
                            title={branch.name}
                          >
                            {branch.name}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Xóa chi nhánh ${branch.name}`}
                            onClick={() =>
                              setEditBranchIds((current) =>
                                current.filter((branchId) => branchId !== id),
                              )
                            }
                          >
                            <X aria-hidden="true" />
                          </Button>
                        </span>
                      );
                    })}
                    {editBranchIds.length === 0 && (
                      <span className="text-sm text-muted-foreground">
                        Chưa áp dụng cho chi nhánh nào.
                      </span>
                    )}
                  </div>
                  <Select
                    value={branchToAdd}
                    onValueChange={(value) => {
                      if (!value) return;
                      setEditBranchIds((current) =>
                        current.includes(value) ? current : [...current, value],
                      );
                      setBranchToAdd("");
                    }}
                  >
                    <SelectTrigger
                      id="edit-plan-branch"
                      className="w-full data-[size=default]:h-11 md:data-[size=default]:h-10 bg-card"
                      disabled={addableBranches.length === 0}
                    >
                      <SelectValue
                        placeholder={
                          addableBranches.length
                            ? "Thêm chi nhánh áp dụng"
                            : "Không còn chi nhánh để thêm"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {addableBranches.map((branch) => (
                        <SelectItem
                          key={branch.id}
                          value={branch.id}
                          className="mb-1"
                        >
                          {branch.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end sm:col-span-2">
                  <Button type="submit" disabled={editing}>
                    {editing ? "Đang lưu…" : "Lưu thay đổi"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        )}

        {canApprovePlans && (
          <Dialog
            open={approvalDialogOpen}
            disablePointerDismissal
            onOpenChange={(open, details) => {
              if (open || details.reason === "close-press") {
                setApprovalDialogOpen(open);
                if (!open) {
                  setApprovalDecision(null);
                  setApprovalReason("");
                  setApprovalError("");
                }
              }
            }}
          >
            <DialogContent className="sm:max-w-lg" closeLabel="Đóng">
              <DialogHeader className="pr-10">
                <DialogTitle>Từ chối kế hoạch</DialogTitle>
                <DialogDescription>
                  Vui lòng nêu lý do để người tạo có thể điều chỉnh và gửi lại
                  kế hoạch.
                </DialogDescription>
              </DialogHeader>
              {approvalError && (
                <p className="text-sm text-destructive" role="alert">
                  {approvalError}
                </p>
              )}
              <form
                className="grid gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (approvalDecision === "REJECTED")
                    void reviewPlan("REJECTED", approvalReason);
                }}
              >
                <div className="grid gap-2">
                  <Label htmlFor="plan-rejection-reason">
                    Lý do từ chối <span className="text-red-600">*</span>
                  </Label>
                  <Textarea
                    id="plan-rejection-reason"
                    className="min-h-24 bg-card"
                    value={approvalReason}
                    onChange={(event) => setApprovalReason(event.target.value)}
                    minLength={1}
                    maxLength={1000}
                    required
                  />
                </div>
                <DialogFooter>
                  <Button
                    type="submit"
                    disabled={approvalSubmitting || !approvalReason.trim()}
                  >
                    {approvalSubmitting ? "Đang gửi…" : "Từ chối kế hoạch"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}

        {canDeletePlans && selectedPlan && (
          <Dialog
            open={deleteDialogOpen}
            disablePointerDismissal
            onOpenChange={(open, details) => {
              if (open || details.reason === "close-press") {
                setDeleteDialogOpen(open);
                if (!open) setDeleteError("");
              }
            }}
          >
            <DialogContent className="sm:max-w-md" closeLabel="Đóng">
              <DialogHeader className="pr-10">
                <DialogTitle>Xóa kế hoạch?</DialogTitle>
                <DialogDescription>
                  Kế hoạch{" "}
                  <strong className="break-words text-foreground">
                    {selectedPlan.name}
                  </strong>{" "}
                  sẽ được ẩn khỏi danh sách. Dữ liệu được giữ lại.
                </DialogDescription>
              </DialogHeader>
              {deleteError && (
                <p
                  className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
                  role="alert"
                >
                  {deleteError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => setDeleteDialogOpen(false)}
                >
                  Hủy
                </Button>
                <Button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    void deletePlan();
                  }}
                >
                  {deleting ? "Đang xóa…" : "Xóa kế hoạch"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        )}

        {notice && <Toast message={notice} onDismiss={() => setNotice('')} />}
        {loadingPlans && (
          <span className="sr-only" role="status">
            Đang tải danh sách kế hoạch.
          </span>
        )}

        <Card className="w-full min-w-0 gap-4 p-4 sm:p-5">
          <CardHeader className="grid-cols-1 grid-rows-1 p-0">
            <CardTitle className="text-base">Tìm kiếm và lọc kế hoạch</CardTitle>
          </CardHeader>
          <CardContent
            className={`grid min-w-0 grid-cols-1 gap-3 p-0 sm:grid-cols-2 ${
              showPlanBranchFilter || showPlanAssigneeFilter
                ? "xl:grid-cols-4"
                : "xl:grid-cols-3"
            } xl:items-end`}
          >
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="plan-search">Tên kế hoạch</Label>
              <p className="text-sm font-medium leading-none"></p>
              <Input
                id="plan-search"
                type="search"
                value={planSearch}
                onChange={(event) => setPlanSearch(event.target.value)}
                placeholder="Tìm theo tên kế hoạch"
                className="h-11 bg-card md:h-10"
              />
            </div>
            {showPlanAssigneeFilter && (
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="plan-assignee-filter">Người thực hiện</Label>
                <Combobox
                  ariaLabel="Người thực hiện"
                  className="w-full"
                  disabled={!canReadTasks || loadingTaskAssignees || Boolean(taskAssigneesError)}
                  emptyMessage="Không tìm thấy người thực hiện."
                  id="plan-assignee-filter"
                  onValueChange={(value) =>
                    setPlanAssigneeFilter(value || ALL_PLAN_FILTER_VALUE)
                  }
                  options={taskAssignees.map((assignee) => ({
                    value: assignee.id,
                    label: `${assignee.displayName} · @${assignee.username}`,
                  }))}
                  placeholder="Tất cả người thực hiện"
                  searchPlaceholder="Tìm người thực hiện"
                  value={
                    planAssigneeFilter === ALL_PLAN_FILTER_VALUE
                      ? ""
                      : planAssigneeFilter
                  }
                />
              </div>
            )}
            {showPlanBranchFilter && (
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="plan-branch-filter">Chi nhánh</Label>
                <Select
                  value={planBranchFilter}
                  onValueChange={(value) => setPlanBranchFilter(value ?? ALL_PLAN_FILTER_VALUE)}
                >
                  <SelectTrigger
                    id="plan-branch-filter"
                    className="h-11 w-full bg-card text-base md:h-10 md:text-sm data-[size=default]:h-11 md:data-[size=default]:h-10"
                  >
                    <SelectValue>{selectedBranchLabel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_PLAN_FILTER_VALUE}>Tất cả chi nhánh</SelectItem>
                    {planBranches.map((branch) => (
                      <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid min-w-0 gap-2 sm:col-span-2 sm:w-1/2 xl:col-span-1 xl:w-full">
              <p className="text-sm font-medium leading-none">Khoảng thời gian</p>
              <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="grid min-w-0 gap-1">
                  <Label htmlFor="plan-period-start-filter" className="text-xs text-muted-foreground">Từ ngày</Label>
                  <Input
                    id="plan-period-start-filter"
                    type="date"
                    aria-label="Khoảng thời gian từ ngày"
                    aria-invalid={invalidPlanPeriodRange}
                    max={planPeriodEndFilter || undefined}
                    value={planPeriodStartFilter}
                    onChange={(event) => setPlanPeriodStartFilter(event.target.value)}
                    className="h-11 min-w-0 bg-card md:h-10"
                  />
                </div>
                <div className="grid min-w-0 gap-1">
                  <Label htmlFor="plan-period-end-filter" className="text-xs text-muted-foreground">Đến ngày</Label>
                  <Input
                    id="plan-period-end-filter"
                    type="date"
                    aria-label="Khoảng thời gian đến ngày"
                    aria-invalid={invalidPlanPeriodRange}
                    min={planPeriodStartFilter || undefined}
                    value={planPeriodEndFilter}
                    onChange={(event) => setPlanPeriodEndFilter(event.target.value)}
                    className="h-11 min-w-0 bg-card md:h-10"
                  />
                </div>
              </div>
            </div>
          </CardContent>
          {invalidPlanPeriodRange && (
            <p className="text-sm text-destructive" role="alert">
              Ngày bắt đầu không được sau ngày kết thúc.
            </p>
          )}
          {showPlanAssigneeFilter && taskAssigneesError && (
            <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
              <p className="text-sm text-destructive">{taskAssigneesError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTaskAssigneesRequestVersion((version) => version + 1)}
              >
                <RotateCw data-icon="inline-start" />
                Tải lại người thực hiện
              </Button>
            </div>
          )}
          {showPlanAssigneeFilter && !canReadTasks && (
            <p className="text-sm text-muted-foreground">
              Cần quyền xem công việc để lọc theo người thực hiện.
            </p>
          )}
        </Card>

        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(260px,0.82fr)_minmax(0,1.18fr)]">
          <Card className="min-w-0 gap-0 overflow-hidden py-0">
            <CardHeader className="flex grid-cols-[1fr_auto] items-center gap-2 border-b px-4 py-4">
              <CardTitle className="text-base">Kế hoạch</CardTitle>
              <span className="text-sm text-muted-foreground">
                {loadingPlans ? "" : canReadPlans ? filteredPlans.length : "—"}
              </span>
            </CardHeader>
            {showPlanSkeleton ? (
              <CardContent aria-busy="true" className="divide-y p-0">
                <ul className="divide-y" aria-hidden="true">
                  {Array.from({ length: 4 }, (_, index) => (
                    <li className="grid gap-2 p-4" key={index}>
                      <Skeleton className="h-4 w-4/5 bg-foreground/5 motion-reduce:animate-none" />
                      <Skeleton className="h-3 w-3/5 bg-foreground/5 motion-reduce:animate-none" />
                      <Skeleton className="h-5 w-16 bg-foreground/5 motion-reduce:animate-none" />
                    </li>
                  ))}
                </ul>
              </CardContent>
            ) : loadingPlans ? (
              <CardContent aria-busy="true" className="min-h-60 p-0" />
            ) : plansError ? (
              <div
                className="grid justify-items-center gap-3 p-6 text-center"
                role="alert"
              >
                <div>
                  <p className="text-sm font-medium text-destructive">
                    Không tải được danh sách kế hoạch
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {plansError}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setPlansRequestVersion((version) => version + 1)
                  }
                >
                  <RotateCw data-icon="inline-start" />
                  Thử lại
                </Button>
              </div>
            ) : !canReadPlans ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Bạn chưa được cấp quyền xem danh sách kế hoạch.
              </p>
            ) : plans.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Chưa có kế hoạch nào trong phạm vi này.
              </p>
            ) : filteredPlans.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                Không tìm thấy kế hoạch phù hợp với bộ lọc.
              </p>
            ) : (
              <CardContent className="max-h-none divide-y overflow-y-auto p-0 lg:max-h-[min(68vh,680px)]">
                {filteredPlans.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    className={`grid w-full min-w-0 gap-2 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${selectedPlanId === plan.id ? "bg-accent hover:bg-accent" : "bg-card hover:bg-primary/10"}`}
                    aria-current={
                      selectedPlanId === plan.id ? "true" : undefined
                    }
                    onClick={(event) => {
                      setSelectedPlanId(plan.id);
                      if (window.matchMedia("(max-width: 1023px)").matches) {
                        mobilePlanDetailTriggerRef.current = event.currentTarget;
                        setMobilePlanDetailOpen(true);
                      }
                    }}
                  >
                    <strong
                      className="line-clamp-1 break-words text-sm font-medium md:line-clamp-2"
                      title={plan.name}
                    >
                      {plan.name}
                    </strong>
                    <span className="flex min-w-0 flex-nowrap items-center gap-x-3 text-xs text-muted-foreground md:flex-wrap md:gap-y-1">
                      <span className="min-w-0 flex-1 truncate md:flex-none md:overflow-visible md:text-clip md:whitespace-normal">
                        {plan.branches
                          .map((branch) => branch.name)
                          .join(", ") || "Chưa gán chi nhánh"}
                      </span>
                      <span className="shrink-0 whitespace-nowrap">
                        {formatDate(plan.periodStart)} –{" "}
                        {formatDate(plan.periodEnd)}
                      </span>
                    </span>
                    <span
                      className="truncate text-xs text-muted-foreground"
                      title={plan.createdBy.displayName}
                    >
                      Người tạo: {plan.createdBy.displayName}
                    </span>
                    <Badge
                      variant={
                        plan.status === "DRAFT" ? "outline" : "secondary"
                      }
                      className="w-fit"
                    >
                      {statusLabels[plan.status] ?? plan.status}
                    </Badge>
                  </button>
                ))}
              </CardContent>
            )}
          </Card>

          {mobilePlanDetailOpen && (
            <button
              type="button"
              aria-label="Đóng chi tiết kế hoạch"
              onClick={() => setMobilePlanDetailOpen(false)}
              className="fixed inset-0 z-40 bg-black/30 lg:hidden"
            />
          )}
          <Card
            className={
              mobilePlanDetailOpen
                ? "fixed inset-3 z-50 max-h-[calc(100dvh-1.5rem)] min-w-0 gap-0 overflow-y-auto rounded-xl border bg-card py-0 shadow-xl lg:static lg:z-auto lg:max-h-none lg:overflow-visible lg:shadow-none"
                : "hidden min-w-0 gap-0 py-0 lg:flex"
            }
            role={mobilePlanDetailOpen ? "dialog" : undefined}
            aria-modal={mobilePlanDetailOpen ? true : undefined}
            aria-labelledby={selectedPlan ? "plan-detail-heading" : undefined}
            data-plan-detail-dialog={mobilePlanDetailOpen ? "" : undefined}
          >
            {showPlanSkeleton ? (
              <CardContent aria-busy="true" className="grid gap-5 p-5 sm:p-6">
                <Skeleton className="h-6 w-3/4 bg-foreground/5 motion-reduce:animate-none" />
                <Skeleton className="h-4 w-2/5 bg-foreground/5 motion-reduce:animate-none" />
                <div className="grid gap-3 sm:grid-cols-3">
                  <Skeleton className="h-16 bg-foreground/5 motion-reduce:animate-none" />
                  <Skeleton className="h-16 bg-foreground/5 motion-reduce:animate-none" />
                  <Skeleton className="h-16 bg-foreground/5 motion-reduce:animate-none" />
                </div>
                <Skeleton className="h-28 bg-foreground/5 motion-reduce:animate-none" />
              </CardContent>
            ) : loadingPlans ? (
              <CardContent aria-busy="true" className="min-h-60 p-0" />
            ) : plansError ? (
              <p className="p-5 text-sm text-muted-foreground">
                Chi tiết kế hoạch sẽ hiển thị sau khi tải lại danh sách.
              </p>
            ) : !canReadPlans ? (
              <p className="p-5 text-sm text-muted-foreground">
                Chi tiết chỉ khả dụng khi tài khoản được cấp quyền xem kế hoạch.
              </p>
            ) : selectedPlan ? (
              <CardContent className="grid gap-5 p-5 sm:p-6">
                <div className="relative min-w-0">
                  <h2
                    id="plan-detail-heading"
                    className="break-words pr-12 text-lg font-semibold tracking-tight lg:pr-0"
                  >
                    {selectedPlan.name}
                  </h2>
                  {mobilePlanDetailOpen && (
                    <button
                      ref={mobilePlanDetailCloseRef}
                      type="button"
                      aria-label="Đóng chi tiết kế hoạch"
                      onClick={() => setMobilePlanDetailOpen(false)}
                      className="absolute right-0 top-0 inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border-strong bg-card text-foreground hover:bg-muted lg:hidden"
                    >
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  )}
                </div>
                <div>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <p className="text-sm text-muted-foreground">
                        {selectedPlan.branches
                          .map((branch) => branch.name)
                          .join(", ") || "Chưa gán chi nhánh"}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          selectedPlan.status === "DRAFT"
                            ? "outline"
                            : "secondary"
                        }
                        className="w-fit"
                      >
                        {statusLabels[selectedPlan.status] ??
                          selectedPlan.status}
                      </Badge>
                      {canManagePlans &&
                        (selectedPlan.status === "DRAFT" ||
                          selectedPlan.status === "REJECTED") && (
                          <Button
                            type="button"
                            disabled={approvalSubmitting}
                            onClick={() => {
                              void submitPlanForApproval(selectedPlan);
                            }}
                          >
                            <Send data-icon="inline-start" />
                            {selectedPlan.status === "REJECTED"
                              ? "Gửi lại duyệt"
                              : "Gửi duyệt"}
                          </Button>
                        )}
                      {canApprovePlans &&
                        selectedPlan.status === "PENDING_APPROVAL" &&
                        (selectedPlan.createdById !== staff?.id ||
                          canApproveOwnPlans) && (
                          <>
                            <Button
                              type="button"
                              disabled={approvalSubmitting}
                              onClick={() => {
                                void reviewPlan("APPROVED");
                              }}
                            >
                              <Check data-icon="inline-start" />
                              Duyệt
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              disabled={approvalSubmitting}
                              onClick={() => {
                                setApprovalDecision("REJECTED");
                                setApprovalReason("");
                                setApprovalError("");
                                setApprovalDialogOpen(true);
                              }}
                            >
                              Từ chối
                            </Button>
                          </>
                        )}
                      {canApprovePlans &&
                        selectedPlan.status === "PENDING_APPROVAL" &&
                        selectedPlan.createdById === staff?.id &&
                        !canApproveOwnPlans && (
                          <span className="text-xs text-muted-foreground">
                            Người tạo không thể tự duyệt
                          </span>
                        )}
                      {canManagePlans && selectedPlan.status === "ACTIVE" && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={archiving}
                          onClick={() => {
                            void archivePlan(selectedPlan);
                          }}
                        >
                          {archiving ? "Đang lưu trữ…" : "Lưu trữ"}
                        </Button>
                      )}
                      {canEditSelectedPlan && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openEditDialog(selectedPlan)}
                        >
                          <Pencil data-icon="inline-start" />
                          Chỉnh sửa
                        </Button>
                      )}
                      {canDeletePlans && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setDeleteError("");
                            setDeleteDialogOpen(true);
                          }}
                        >
                          <Trash2 data-icon="inline-start" />
                          Xóa
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {approvalError && (
                  <p className="text-sm text-destructive" role="alert">
                    {approvalError}
                  </p>
                )}
                <div className="grid gap-3 border-y py-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="grid gap-1">
                    <span className="text-xs text-muted-foreground">
                      Chi nhánh áp dụng
                    </span>
                    <strong className="text-sm font-medium">
                      {selectedPlan.branches
                        .map((branch) => branch.name)
                        .join(", ") || "Chưa gán chi nhánh"}
                    </strong>
                  </div>
                  <div className="grid gap-1">
                    <span className="text-xs text-muted-foreground">
                      Ngày bắt đầu
                    </span>
                    <strong className="text-sm font-medium">
                      {formatDate(selectedPlan.periodStart)}
                    </strong>
                  </div>
                  <div className="grid gap-1">
                    <span className="text-xs text-muted-foreground">
                      Ngày kết thúc
                    </span>
                    <strong className="text-sm font-medium">
                      {formatDate(selectedPlan.periodEnd)}
                    </strong>
                  </div>
                  <div className="grid min-w-0 gap-1">
                    <span className="text-xs text-muted-foreground">
                      Người tạo
                    </span>
                    <strong className="break-words text-sm font-medium">
                      {selectedPlan.createdBy.displayName}
                    </strong>
                    <span className="break-all text-xs text-muted-foreground">
                      @{selectedPlan.createdBy.username}
                    </span>
                  </div>
                </div>
                {selectedPlan.description && (
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
                    {selectedPlan.description}
                  </p>
                )}
                <div className="grid gap-3">
                  <h3 className="text-sm font-semibold">
                    Chỉ tiêu trong kế hoạch
                  </h3>
                  {selectedPlan.metrics.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {selectedPlan.metrics.map((metric) => (
                        <div
                          className="grid gap-2 rounded-lg border p-4"
                          key={metric.id}
                        >
                          <strong className="break-words text-sm font-medium">
                            {metric.name}
                          </strong>
                          <span className="text-2xl font-semibold tracking-tight">
                            {formatTarget(metric.target, metric.unit)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            Đơn vị: {metric.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Kế hoạch này chưa có chỉ tiêu.
                    </p>
                  )}
                  <p className="text-xs leading-5 text-muted-foreground">
                    Tiến độ và KPI được theo dõi trong trang Công việc.
                  </p>
                </div>
                {selectedPlan.approvals.length > 0 && (
                  <section
                    className="grid gap-3 border-t pt-4"
                    aria-labelledby="plan-approval-history"
                  >
                    <h3
                      id="plan-approval-history"
                      className="text-sm font-semibold"
                    >
                      Lịch sử phê duyệt
                    </h3>
                    <ol className="grid gap-3">
                      {selectedPlan.approvals.map((approval) => (
                        <li
                          className="grid gap-1 border-l-2 border-border pl-3"
                          key={approval.id}
                        >
                          <p className="text-sm font-medium">
                            {approval.decision === "APPROVED"
                              ? "Đã duyệt"
                              : "Đã từ chối"}
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              · {approval.reviewer.displayName}
                            </span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Lần gửi {approval.version} ·{" "}
                            {formatDate(approval.createdAt)}
                          </p>
                          {approval.reason && (
                            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                              {approval.reason}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
              </CardContent>
            ) : (
              <CardContent className="grid min-h-60 place-items-center p-6 text-center">
                <p className="max-w-sm text-sm text-muted-foreground">
                  Chọn một kế hoạch để xem chi tiết, hoặc tạo kế hoạch mới nếu
                  bạn có quyền.
                </p>
              </CardContent>
            )}
          </Card>
        </div>
      </section>
    </WorkspaceLayout>
  );
}
