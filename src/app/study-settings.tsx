"use client";

import { useState } from "react";
import { Check, Plus, Settings2, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  sameStudySettings, STUDY_TASK_TYPE_NAME_LIMIT, TASK_COLORS, taskColor, type TaskColor,
  type StudySettings,
} from "@/src/lib/study-plan";

function ColorPicker({ color, disabled, onChange }: {
  color: TaskColor; disabled: boolean; onChange: (color: TaskColor) => void;
}) {
  return <div className="kg-color-picker" role="group" aria-label="Màu nhãn">
    {(Object.keys(TASK_COLORS) as TaskColor[]).map(key =>
      <button key={key} type="button" data-task-color={key} disabled={disabled}
        title={TASK_COLORS[key]} aria-label={TASK_COLORS[key]} aria-pressed={key === color}
        onClick={() => onChange(key)}>
        {key === color && <Check size={16} aria-hidden="true" />}
      </button>)}
  </div>;
}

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
  const [newType, setNewType] = useState<{ name: string; color: TaskColor }>();
  const [editingColor, setEditingColor] = useState<string>();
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
      setEditingColor(undefined);
      setNewType(undefined);
      setDraft(editSettings(settings));
    } else if (!saving) setDraft(undefined);
  }}>
    <DialogTrigger asChild>
      <button type="button" className="kg-secondary" title="Cài đặt" disabled={disabled}><Settings2 size={16} /> Cài đặt</button>
    </DialogTrigger>
    <DialogContent className="kg-edit-dialog" aria-describedby={undefined}>
      <DialogTitle>Cài đặt</DialogTitle>
      {draft && <form className="kg-form" onSubmit={async event => {
        event.preventDefault();
        if (newType) addType();
        else if (canSave && await onSave(next)) setDraft(undefined);
      }}>
        <fieldset className="kg-settings-fields">
          <legend>Loại công việc</legend>
          <small>Chọn nhãn để đổi màu.</small>
          <ul className="kg-settings-types">{draft.taskTypes.map(type => {
            const inUse = usedTypeIds.has(type.id);
            return <li key={type.id}>
              <div className="kg-type-setting">
                <button type="button" className="kg-type-label" data-task-color={taskColor(type.id, type.color)}
                  aria-label={"Đổi màu " + type.name} title="Đổi màu" aria-expanded={editingColor === type.id}
                  disabled={disabled} onClick={() => setEditingColor(editingColor === type.id ? undefined : type.id)}>
                  {type.name}
                </button>
                {inUse && <small>Đang được sử dụng</small>}
                {editingColor === type.id && <ColorPicker color={taskColor(type.id, type.color)} disabled={disabled}
                  onChange={color => setDraft({ ...draft, taskTypes: draft.taskTypes.map(item =>
                    item.id === type.id ? { ...item, color } : item) })} />}
              </div>
              <button type="button" className="kg-icon kg-danger" aria-label={`Xóa loại ${type.name}`} disabled={disabled || inUse}
                onClick={() => setDraft({ ...draft, taskTypes: draft.taskTypes.filter(item => item.id !== type.id) })}>
                <Trash2 size={15} />
              </button>
            </li>;
          })}</ul>
          {newType ? <div className="kg-settings-add-type">
            <label>Tên loại<input type="text" value={newType.name} maxLength={STUDY_TASK_TYPE_NAME_LIMIT} disabled={disabled}
              onChange={event => setNewType({ ...newType, name: event.target.value })} /></label>
            <ColorPicker color={newType.color} disabled={disabled} onChange={color => setNewType({ ...newType, color })} />
            <div className="kg-settings-type-actions">
              <button type="button" className="kg-secondary" disabled={disabled} onClick={() => setNewType(undefined)}>Hủy thêm</button>
              <button type="button" className="kg-secondary" disabled={disabled || !newType.name.trim()} onClick={addType}>Thêm</button>
            </div>
          </div> : <button type="button" className="kg-secondary kg-settings-add-type" disabled={disabled}
            onClick={() => setNewType({ name: "", color: "pink" })}><Plus size={16} /> Thêm loại</button>}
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
