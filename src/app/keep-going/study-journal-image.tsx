"use client";

import { createContext, useContext, useRef, useState, type PointerEvent } from "react";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import Image from "@tiptap/extension-image";
import Paragraph from "@tiptap/extension-paragraph";
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import {
  CHECK_IN_IMAGE_LIMIT, CHECK_IN_IMAGE_MAX_WIDTH, CHECK_IN_IMAGE_MIN_WIDTH, CHECK_IN_IMAGE_TYPES,
  checkInImageId, checkInImageReference, checkInImageSource, type CheckInImageLayout, type CheckInImages,
} from "@/src/lib/check-in-images";

export const JournalImages = createContext<CheckInImages | undefined>(undefined);

const imageAlignmentControls = [
  { align: "left", icon: AlignLeft, label: "Căn ảnh sang trái" },
  { align: "center", icon: AlignCenter, label: "Căn ảnh ở giữa" },
  { align: "right", icon: AlignRight, label: "Căn ảnh sang phải" },
] as const;

export const JournalParagraph = Paragraph.extend({
  parseMarkdown(token, helpers) {
    // Tiptap's default paragraph parser promotes an image-only paragraph to a block image.
    const tokens = token.tokens ?? [];
    if (tokens.length === 1 && tokens[0].type === "image") {
      return helpers.createNode("paragraph", undefined, helpers.parseInline(tokens));
    }
    return this.parent?.(token, helpers) ?? helpers.createNode("paragraph", undefined, helpers.parseInline(tokens));
  },
});

export function JournalImage({ source, alt, widthOverride }: { source?: string; alt?: string; widthOverride?: number }) {
  const images = useContext(JournalImages);
  const reference = checkInImageReference(source);
  const data = reference ? images?.[reference.id] : undefined;
  if (!data) return null;
  const width = widthOverride ?? reference?.width;
  return <img className="kg-journal-image" src={data} alt={alt || "Ảnh check-in"} style={{ width }}
    data-align={reference?.align} data-resized={width !== undefined} />;
}

function clampImageWidth(width: number, maxWidth = CHECK_IN_IMAGE_MAX_WIDTH) {
  return Math.min(maxWidth, Math.max(CHECK_IN_IMAGE_MIN_WIDTH, Math.round(width)));
}

function JournalImageNode({ editor, getPos, node, selected, updateAttributes }: NodeViewProps) {
  const imageFrame = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ startX: number; startWidth: number; width: number; maxWidth: number; scale: number } | null>(null);
  const [dragWidth, setDragWidth] = useState<number>();
  const reference = checkInImageReference(node.attrs.src);
  const showControls = selected && editor.isEditable && !!reference;

  function setLayout(layout: CheckInImageLayout) {
    if (!editor.isEditable || !reference) return;
    const src = checkInImageSource(reference.id, { ...reference, ...layout });
    if (src !== node.attrs.src) updateAttributes({ src });
  }

  function startResize(event: PointerEvent<HTMLButtonElement>) {
    const image = imageFrame.current?.querySelector("img");
    if (!image || !editor.isEditable) return;
    event.preventDefault();
    const boundary = image.closest("td, th") ?? editor.view.dom;
    const style = getComputedStyle(boundary);
    const available = boundary.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const startWidth = image.getBoundingClientRect().width;
    drag.current = {
      startX: event.clientX,
      startWidth,
      width: startWidth,
      maxWidth: clampImageWidth(available),
      scale: reference?.align === "right" ? -1 : reference?.align === "center" ? 2 : 1,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveResize(event: PointerEvent<HTMLButtonElement>) {
    const resizing = drag.current;
    if (!resizing) return;
    const offset = (event.clientX - resizing.startX) * resizing.scale;
    resizing.width = clampImageWidth(resizing.startWidth + offset, resizing.maxWidth);
    setDragWidth(resizing.width);
  }

  function endResize(commit: boolean) {
    const resizing = drag.current;
    drag.current = null;
    setDragWidth(undefined);
    if (commit && resizing && Math.round(resizing.startWidth) !== resizing.width) setLayout({ width: resizing.width });
  }

  return <NodeViewWrapper as="span" className="kg-journal-image-node" data-selected={selected}
    data-align={reference?.align} contentEditable={false}>
    <span className="kg-journal-image-frame" ref={imageFrame} onClick={() => {
      const pos = getPos();
      if (!selected && editor.isEditable && typeof pos === "number") editor.commands.setNodeSelection(pos);
    }}>
      <JournalImage source={node.attrs.src} alt={node.attrs.alt} widthOverride={dragWidth} />
      {showControls && <button type="button" className="kg-image-resize-handle" aria-label="Kéo để chỉnh chiều rộng ảnh"
        title="Kéo để chỉnh chiều rộng ảnh" tabIndex={-1}
        onClick={event => event.stopPropagation()}
        onPointerDown={startResize} onPointerMove={moveResize}
        onPointerUp={() => endResize(true)} onLostPointerCapture={() => endResize(false)} />}
      {showControls && <span className="kg-image-controls" role="group" aria-label="Định dạng ảnh">
        {imageAlignmentControls.map(({ align, icon: Icon, label }) => <button type="button" key={align}
          aria-label={label} title={label} aria-pressed={reference.align === align}
          onMouseDown={event => event.preventDefault()}
          onClick={() => setLayout({ align: reference.align === align ? undefined : align })}>
          <Icon size={16} aria-hidden="true" />
        </button>)}
        <label className="kg-image-width">
          <input key={reference.width ?? "auto"} aria-label="Chiều rộng ảnh (px)" type="number" placeholder="Tự động"
            min={CHECK_IN_IMAGE_MIN_WIDTH} max={CHECK_IN_IMAGE_MAX_WIDTH} defaultValue={reference.width}
            onBlur={event => {
              const { value, valueAsNumber } = event.currentTarget;
              if (!value) setLayout({ width: undefined });
              else if (Number.isFinite(valueAsNumber)) setLayout({ width: clampImageWidth(valueAsNumber) });
            }}
            onKeyDown={event => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                event.currentTarget.blur();
              }
            }} />
          px
        </label>
      </span>}
    </span>
  </NodeViewWrapper>;
}

export const JournalImageExtension = Image.extend({
  parseHTML() {
    return [{
      tag: "img[src]",
      getAttrs: element => checkInImageId(element.getAttribute("src")) ? null : false,
    }];
  },
  addInputRules: () => [],
  addNodeView() {
    return ReactNodeViewRenderer(JournalImageNode, { as: "span" });
  },
}).configure({ inline: true });

export async function encodeJournalImage(file: File) {
  if (!CHECK_IN_IMAGE_TYPES.includes(file.type)) {
    throw new Error("Chọn ảnh PNG, JPEG hoặc WebP.");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Trình duyệt chưa xử lý được ảnh này.");

    // Keep screenshots readable while fitting the plan's existing storage budget.
    let scale = Math.min(1, CHECK_IN_IMAGE_MAX_WIDTH / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 6; attempt++) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/webp", 0.86);
      if (data !== "data:," && data.length <= CHECK_IN_IMAGE_LIMIT) return data;
      scale *= 0.72;
    }
    throw new Error("Ảnh còn quá lớn sau khi thu nhỏ. Hãy chọn ảnh nhỏ hơn.");
  } finally {
    bitmap.close();
  }
}
