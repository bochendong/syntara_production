import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { getLocalDemoCourseHardRules } from '@/lib/teacher/local-demo-fixtures';
import { backendFetch } from '@/lib/utils/backend-api';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Loader2, Save, Plus } from 'lucide-react';

type CourseHardRuleRecord = {
  id: string;
  courseId: string;
  ownerId: string;
  content: string;
  position: number;
  createdAt: string;
  updatedAt: string;
};

export function useStudioHardRules({
  courseId,
  teacherId,
  localDemo,
  activeTab,
  setError,
}: {
  courseId: string;
  teacherId: string;
  localDemo: boolean;
  activeTab: 'overview' | 'hard_rules' | null;
  setError: (message: string) => void;
}) {
  const [hardRules, setHardRules] = useState<CourseHardRuleRecord[]>([]);
  const [hardRuleDrafts, setHardRuleDrafts] = useState<Record<string, string>>({});
  const [newHardRule, setNewHardRule] = useState('');
  const [hardRulesLoaded, setHardRulesLoaded] = useState(false);
  const [hardRulesLoading, setHardRulesLoading] = useState(false);
  const [savingHardRuleId, setSavingHardRuleId] = useState('');
  const [hardRuleDialogOpen, setHardRuleDialogOpen] = useState(false);
  const [editingHardRuleId, setEditingHardRuleId] = useState('');
  const hardRuleRefreshRef = useRef(false);
  const hardRulesLoadedRef = useRef(false);
  const dirtyHardRuleIdsRef = useRef(new Set<string>());

  const loadHardRules = useCallback(
    async (showError = false) => {
      if (!teacherId || hardRuleRefreshRef.current) return;
      if (localDemo) {
        const rules = getLocalDemoCourseHardRules(courseId, teacherId);
        setHardRules(rules);
        setHardRuleDrafts(Object.fromEntries(rules.map((rule) => [rule.id, rule.content])));
        setHardRulesLoaded(true);
        hardRulesLoadedRef.current = true;
        return;
      }
      hardRuleRefreshRef.current = true;
      setHardRulesLoading(true);
      try {
        const response = await backendFetch(
          `/api/teacher/courses/${encodeURIComponent(courseId)}/hard-rules`,
          { method: 'GET', timeoutMs: 20_000 },
        );
        const payload = (await response.json().catch(() => ({}))) as {
          rules?: CourseHardRuleRecord[];
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error || '读取 Hard Rule 失败');
        const rules = Array.isArray(payload.rules) ? payload.rules : [];
        if (dirtyHardRuleIdsRef.current.size > 0) return;
        setHardRules(rules);
        setHardRuleDrafts(Object.fromEntries(rules.map((rule) => [rule.id, rule.content])));
        dirtyHardRuleIdsRef.current.clear();
        setHardRulesLoaded(true);
        hardRulesLoadedRef.current = true;
      } catch (loadError) {
        if (showError) {
          setError(loadError instanceof Error ? loadError.message : '读取 Hard Rule 失败');
        }
      } finally {
        setHardRulesLoading(false);
        hardRuleRefreshRef.current = false;
      }
    },
    [courseId, localDemo, teacherId, setError],
  );

  const hasUnsavedHardRuleChanges = useMemo(
    () =>
      hardRules.some(
        (rule) => (hardRuleDrafts[rule.id] ?? rule.content).trim() !== rule.content.trim(),
      ),
    [hardRuleDrafts, hardRules],
  );

  useEffect(() => {
    if (!activeTab || !teacherId) return;
    if (!hasUnsavedHardRuleChanges) {
      void loadHardRules(!hardRulesLoadedRef.current);
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible' && !hasUnsavedHardRuleChanges) {
        void loadHardRules(false);
      }
    };
    const interval = window.setInterval(refreshWhenVisible, 60_000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [hasUnsavedHardRuleChanges, loadHardRules, activeTab, teacherId]);

  const closeHardRuleDialog = () => {
    if (
      savingHardRuleId === 'new' ||
      (editingHardRuleId && savingHardRuleId === editingHardRuleId)
    ) {
      return;
    }
    if (editingHardRuleId) {
      const original = hardRules.find((rule) => rule.id === editingHardRuleId)?.content ?? '';
      setHardRuleDrafts((current) => ({ ...current, [editingHardRuleId]: original }));
      dirtyHardRuleIdsRef.current.delete(editingHardRuleId);
    }
    setHardRuleDialogOpen(false);
    setEditingHardRuleId('');
    setNewHardRule('');
  };

  const openCreateHardRuleDialog = () => {
    setEditingHardRuleId('');
    setNewHardRule('');
    setHardRuleDialogOpen(true);
  };

  const openEditHardRuleDialog = (rule: CourseHardRuleRecord) => {
    setEditingHardRuleId(rule.id);
    setHardRuleDrafts((current) => ({
      ...current,
      [rule.id]: current[rule.id] ?? rule.content,
    }));
    setHardRuleDialogOpen(true);
  };

  const handleCreateHardRule = async () => {
    const content = newHardRule.trim();
    if (!content || savingHardRuleId) return;
    setSavingHardRuleId('new');
    setError('');
    try {
      if (localDemo) {
        const now = new Date().toISOString();
        const rule: CourseHardRuleRecord = {
          id: `${courseId}-hard-rule-${Date.now()}`,
          courseId,
          ownerId: teacherId,
          content,
          position: hardRules.length,
          createdAt: now,
          updatedAt: now,
        };
        setHardRules((current) => [...current, rule]);
        setHardRuleDrafts((current) => ({ ...current, [rule.id]: rule.content }));
        setNewHardRule('');
        setHardRuleDialogOpen(false);
        setEditingHardRuleId('');
        setHardRulesLoaded(true);
        hardRulesLoadedRef.current = true;
        return;
      }
      const response = await backendFetch(
        `/api/teacher/courses/${encodeURIComponent(courseId)}/hard-rules`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ content }),
          timeoutMs: 20_000,
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        rule?: CourseHardRuleRecord;
        error?: string;
      };
      if (!response.ok || !payload.rule) {
        throw new Error(payload.error || '添加 Hard Rule 失败');
      }
      setHardRules((current) => [...current, payload.rule as CourseHardRuleRecord]);
      setHardRuleDrafts((current) => ({
        ...current,
        [payload.rule!.id]: payload.rule!.content,
      }));
      setNewHardRule('');
      setHardRuleDialogOpen(false);
      setEditingHardRuleId('');
      setHardRulesLoaded(true);
      hardRulesLoadedRef.current = true;
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : '添加 Hard Rule 失败');
    } finally {
      setSavingHardRuleId('');
    }
  };

  const handleUpdateHardRule = async (rule: CourseHardRuleRecord) => {
    const content = (hardRuleDrafts[rule.id] ?? rule.content).trim();
    if (!content || savingHardRuleId) return;
    setSavingHardRuleId(rule.id);
    setError('');
    try {
      if (localDemo) {
        const savedRule: CourseHardRuleRecord = {
          ...rule,
          content,
          updatedAt: new Date().toISOString(),
        };
        setHardRules((current) =>
          current.map((candidate) => (candidate.id === savedRule.id ? savedRule : candidate)),
        );
        setHardRuleDrafts((current) => ({ ...current, [savedRule.id]: savedRule.content }));
        dirtyHardRuleIdsRef.current.delete(savedRule.id);
        setHardRuleDialogOpen(false);
        setEditingHardRuleId('');
        return;
      }
      const response = await backendFetch(
        `/api/teacher/courses/${encodeURIComponent(courseId)}/hard-rules/${encodeURIComponent(rule.id)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ content }),
          timeoutMs: 20_000,
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        rule?: CourseHardRuleRecord;
        error?: string;
      };
      if (!response.ok || !payload.rule) {
        throw new Error(payload.error || '保存 Hard Rule 失败');
      }
      const savedRule = payload.rule;
      setHardRules((current) =>
        current.map((candidate) => (candidate.id === savedRule.id ? savedRule : candidate)),
      );
      setHardRuleDrafts((current) => ({ ...current, [savedRule.id]: savedRule.content }));
      dirtyHardRuleIdsRef.current.delete(savedRule.id);
      setHardRuleDialogOpen(false);
      setEditingHardRuleId('');
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : '保存 Hard Rule 失败');
    } finally {
      setSavingHardRuleId('');
    }
  };

  const handleDeleteHardRule = async (rule: CourseHardRuleRecord) => {
    if (
      savingHardRuleId ||
      !window.confirm('确定删除这条 Hard Rule？删除后，新的课程聊天将不再使用它。')
    )
      return;
    setSavingHardRuleId(rule.id);
    setError('');
    try {
      if (!localDemo) {
        const response = await backendFetch(
          `/api/teacher/courses/${encodeURIComponent(courseId)}/hard-rules/${encodeURIComponent(rule.id)}`,
          { method: 'DELETE', timeoutMs: 20_000 },
        );
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error || '删除 Hard Rule 失败');
        }
      }
      setHardRules((current) => current.filter((candidate) => candidate.id !== rule.id));
      setHardRuleDrafts((current) => {
        const next = { ...current };
        delete next[rule.id];
        return next;
      });
      dirtyHardRuleIdsRef.current.delete(rule.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : '删除 Hard Rule 失败');
    } finally {
      setSavingHardRuleId('');
    }
  };

  return {
    hardRules,
    hardRulesLoading,
    hardRulesLoaded,
    hardRuleDrafts,
    savingHardRuleId,
    openCreateHardRuleDialog,
    openEditHardRuleDialog,
    handleDeleteHardRule,
    dialog: {
      hardRuleDialogOpen,
      setHardRuleDialogOpen,
      closeHardRuleDialog,
      editingHardRuleId,
      hardRules,
      hardRuleDrafts,
      newHardRule,
      dirtyHardRuleIdsRef,
      setHardRuleDrafts,
      setNewHardRule,
      savingHardRuleId,
      handleUpdateHardRule,
      handleCreateHardRule,
    },
  };
}

export function StudioHardRuleDialog({
  hardRuleDialogOpen,
  setHardRuleDialogOpen,
  closeHardRuleDialog,
  editingHardRuleId,
  hardRules,
  hardRuleDrafts,
  newHardRule,
  dirtyHardRuleIdsRef,
  setHardRuleDrafts,
  setNewHardRule,
  savingHardRuleId,
  handleUpdateHardRule,
  handleCreateHardRule,
}: ReturnType<typeof useStudioHardRules>['dialog']) {
  return (
    <Dialog
      open={hardRuleDialogOpen}
      onOpenChange={(open) => {
        if (!open) {
          closeHardRuleDialog();
          return;
        }
        setHardRuleDialogOpen(true);
      }}
    >
      <DialogContent className="flex max-w-lg flex-col rounded-3xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{editingHardRuleId ? '编辑 Hard Rule' : '添加新的 Hard Rule'}</DialogTitle>
          <DialogDescription>
            规则会注入课程聊天的 system prompt。每门课程最多 30 条，每条最多 1000 字。
          </DialogDescription>
        </DialogHeader>
        <div className="mt-1 flex min-h-0 flex-1 flex-col">
          {(() => {
            const editingRule = editingHardRuleId
              ? hardRules.find((rule) => rule.id === editingHardRuleId)
              : null;
            const dialogValue = editingRule
              ? (hardRuleDrafts[editingRule.id] ?? editingRule.content)
              : newHardRule;
            const dialogChanged = editingRule
              ? dialogValue.trim() !== editingRule.content.trim()
              : Boolean(dialogValue.trim());
            return (
              <>
                <Textarea
                  id="course-hard-rule-dialog"
                  value={dialogValue}
                  maxLength={1000}
                  className="min-h-0 flex-1 resize-none field-sizing-fixed rounded-xl border-violet-200 bg-violet-50/40 shadow-none dark:border-violet-400/20 dark:bg-violet-400/[0.06]"
                  placeholder="例如：讲解代码时必须先解释运行结果，再展示实现；不得直接给出作业最终答案。"
                  onChange={(event) => {
                    const value = event.target.value;
                    if (editingRule) {
                      if (value.trim() === editingRule.content.trim()) {
                        dirtyHardRuleIdsRef.current.delete(editingRule.id);
                      } else {
                        dirtyHardRuleIdsRef.current.add(editingRule.id);
                      }
                      setHardRuleDrafts((current) => ({
                        ...current,
                        [editingRule.id]: value,
                      }));
                      return;
                    }
                    setNewHardRule(value);
                  }}
                />
                <div className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-3">
                  <span className="text-xs tabular-nums text-slate-400">
                    {dialogValue.length}/1000 · {hardRules.length}/30 条
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="rounded-xl"
                      onClick={closeHardRuleDialog}
                    >
                      取消
                    </Button>
                    {editingRule ? (
                      <Button
                        type="button"
                        className="rounded-xl bg-violet-600 text-white hover:bg-violet-700"
                        disabled={
                          !dialogChanged ||
                          !dialogValue.trim() ||
                          savingHardRuleId === editingRule.id
                        }
                        onClick={() => void handleUpdateHardRule(editingRule)}
                      >
                        {savingHardRuleId === editingRule.id ? (
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                        ) : (
                          <Save className="mr-1.5 size-3.5" />
                        )}
                        保存修改
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        className="rounded-xl bg-violet-600 text-white hover:bg-violet-700"
                        disabled={
                          !newHardRule.trim() ||
                          savingHardRuleId === 'new' ||
                          hardRules.length >= 30
                        }
                        onClick={() => void handleCreateHardRule()}
                      >
                        {savingHardRuleId === 'new' ? (
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                        ) : (
                          <Plus className="mr-1.5 size-3.5" />
                        )}
                        添加规则
                      </Button>
                    )}
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      </DialogContent>
    </Dialog>
  );
}
