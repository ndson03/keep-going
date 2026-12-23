"use client";

import { useState } from "react";
import { Plus, Settings2, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  sameStudySettings, STUDY_TASK_TYPE_NAME_LIMIT,
  type StudySettings,
} from "@/src/lib/study-plan";

function editSettings(settings: StudySettings) {
  return {
    original: settings,
    taskTypes: settings.taskTypes,
  };
}

export function StudySettingsDialog({ settings, usedTypeIds, disabled, saving, conflict, onReload, onSave }: {
  settings: StudySettings;
  usedTypeIds: ReadonlySet<string>;
  disabled: boolean;
  saving: boolean;
  conflict: boolean;
  onReload: () => Promise<void>;
  onSave: (settings: StudySettings) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<ReturnType<typeof editSettings>>();
  const [newType, setNewType] = useState<{ name: string }>();
  const next = draft && {
    taskTypes: draft.taskTypes,
  };
  const changedOnServer = draft && !sameStudySettings(draft.original, settings);
  const pendingTypeIds = new Set(draft?.taskTypes.map(type => type.id));
  const removedUsedType = draft && [...usedTypeIds].some(id => !pendingTypeIds.has(id));
  const canSave = next && !disabled && !conflict && !changedOnServer && !removedUsedType
    && !sameStudySettings(next, settings);

  function addType() {
    if (!draft || !newType?.name.trim() || disabled) return;
    setDraft({ ...draft, taskTypes: [...draft.taskTypes, { ...newType, name: newType.name.trim(), id: crypto.randomUUID() }] });
    setNewType(undefined);
  }

  return <Dialog open={!!draft} onOpenChange={open => {
    if (open) {
      setNewType(undefined);
      setDraft(editSettings(settings));
    } else if (!saving) setDraft(undefined);
  }}>
    <DialogTrigger asChild>
      <button type="button" className="kg-secondary" disabled={disabled}><Settings2 size={16} /> Cài đặt lịch</button>
    </DialogTrigger>
    <DialogContent className="kg-edit-dialog" aria-describedby={undefined}>
      <DialogTitle>Cài đặt lịch</DialogTitle>
      {draft && <form className="kg-form" onSubmit={async event => {
        event.preventDefault();
        if (newType) addType();
        else if (canSave && await onSave(next)) setDraft(undefined);
      }}>
        <fieldset className="kg-settings-fields">
          <legend>Loại công việc</legend>
          <ul className="kg-settings-types">{draft.taskTypes.map(type => {
            const inUse = usedTypeIds.has(type.id);
            return <li key={type.id}>
              <span>{type.name}{inUse && <small>Đang được sử dụng</small>}</span>
              <button type="button" className="kg-icon kg-danger" aria-label={`Xóa loại ${type.name}`} disabled={disabled || inUse}
                onClick={() => setDraft({ ...draft, taskTypes: draft.taskTypes.filter(item => item.id !== type.id) })}>
                <Trash2 size={15} />
              </button>
            </li>;
          })}</ul>
          {newType ? <div className="kg-settings-add-type">
            <label>Tên loại<input type="text" value={newType.name} maxLength={STUDY_TASK_TYPE_NAME_LIMIT} disabled={disabled}
              onChange={event => setNewType({ ...newType, name: event.target.value })} /></label>
            <div className="kg-settings-type-actions">
              <button type="button" className="kg-secondary" disabled={disabled} onClick={() => setNewType(undefined)}>Hủy thêm</button>
              <button type="button" className="kg-secondary" disabled={disabled || !newType.name.trim()} onClick={addType}>Thêm</button>
            </div>
          </div> : <button type="button" className="kg-secondary kg-settings-add-type" disabled={disabled}
            onClick={() => setNewType({ name: "" })}><Plus size={16} /> Thêm loại</button>}
        </fieldset>
        {(conflict || changedOnServer || removedUsedType) && <div className="kg-notice" role="alert">
          {removedUsedType ? "Không thể xóa loại còn công việc sử dụng." : "Lịch đã thay đổi."} <button type="button" className="kg-quiet" disabled={disabled} onClick={async () => {
            setNewType(undefined);
            if (conflict) {
              await onReload();
              setDraft(undefined);
            } else setDraft(editSettings(settings));
          }}>Tải phiên bản mới</button>
        </div>}
        <div className="kg-confirm-actions">
          <button type="button" className="kg-secondary" disabled={saving} onClick={() => setDraft(undefined)}>Hủy</button>
          <button className="kg-primary" disabled={!canSave || !!newType} aria-busy={saving}>Lưu</button>
        </div>
      </form>}
    </DialogContent>
  </Dialog>;
}
