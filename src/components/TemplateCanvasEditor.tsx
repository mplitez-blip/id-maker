import React, { useEffect, useRef, useState } from 'react';
import { Stage, Layer, Rect, Text, Image as KonvaImage, Transformer } from 'react-konva';
import type Konva from 'konva';
import QRCode from 'qrcode';
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  QrCode,
  Square,
  Trash2,
  Type,
  UserSquare2,
  Save,
} from 'lucide-react';
import {
  STUDENT_FIELD_LABELS,
  type IdTemplate,
  type ImageElement,
  type QrElement,
  type RectElement,
  type StudentFieldKey,
  type TemplateElement,
  type TextElement,
} from '../types/template';
import { api } from '../lib/api';
import { useBeforeUnload } from '../lib/useBeforeUnload';

const PX_PER_MM = 5;

function useKonvaImg(src?: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!src) {
      setImg(null);
      return;
    }
    const image = new window.Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => setImg(image);
    image.onerror = () => setImg(null);
    image.src = src;
  }, [src]);
  return img;
}

function CanvasQrNode({
  el,
  onSelect,
  onChange,
}: {
  el: QrElement;
  onSelect: () => void;
  onChange: (patch: Partial<QrElement>) => void;
}) {
  const [qrUrl, setQrUrl] = useState<string>('');
  useEffect(() => {
    let active = true;
    const sample = el.binding === 'full_name' ? 'JUAN M. DELA CRUZ' : '123456789012';
    QRCode.toDataURL(sample, {
      width: 160,
      margin: 1,
      color: { dark: el.fgColor || '#0F172A', light: el.bgColor || '#FFFFFF' },
    }).then((url) => {
      if (active) setQrUrl(url);
    });
    return () => {
      active = false;
    };
  }, [el.binding, el.fgColor, el.bgColor]);

  const img = useKonvaImg(qrUrl);

  if (!img) {
    return (
      <Rect
        id={el.id}
        x={el.x * PX_PER_MM}
        y={el.y * PX_PER_MM}
        width={el.width * PX_PER_MM}
        height={el.height * PX_PER_MM}
        fill={el.bgColor || '#FFFFFF'}
        stroke="#0F172A"
        strokeWidth={1}
        draggable
        onClick={onSelect}
        onTap={onSelect}
      />
    );
  }

  return (
    <KonvaImage
      id={el.id}
      image={img}
      x={el.x * PX_PER_MM}
      y={el.y * PX_PER_MM}
      width={el.width * PX_PER_MM}
      height={el.height * PX_PER_MM}
      draggable
      onClick={onSelect}
      onTap={onSelect}
      onDragEnd={(e) =>
        onChange({
          x: Number((e.target.x() / PX_PER_MM).toFixed(1)),
          y: Number((e.target.y() / PX_PER_MM).toFixed(1)),
        })
      }
      onTransformEnd={(e) => {
        const node = e.target;
        const scaleX = node.scaleX();
        const scaleY = node.scaleY();
        node.scaleX(1);
        node.scaleY(1);
        const side = Math.max(8, Number(((Math.max(node.width() * scaleX, node.height() * scaleY)) / PX_PER_MM).toFixed(1)));
        onChange({
          x: Number((node.x() / PX_PER_MM).toFixed(1)),
          y: Number((node.y() / PX_PER_MM).toFixed(1)),
          width: side,
          height: side,
        });
      }}
    />
  );
}

function CanvasImageNode({
  el,
  onSelect,
  onChange,
}: {
  el: ImageElement;
  onSelect: () => void;
  onChange: (patch: Partial<ImageElement>) => void;
}) {
  const src = el.isPhotoSlot ? undefined : el.r2Key ? `/api/assets/${el.r2Key}` : el.src;
  const img = useKonvaImg(src);

  if (el.isPhotoSlot || !img) {
    return (
      <>
        <Rect
          id={el.id}
          x={el.x * PX_PER_MM}
          y={el.y * PX_PER_MM}
          width={el.width * PX_PER_MM}
          height={el.height * PX_PER_MM}
          fill={el.isPhotoSlot ? '#E2E8F0' : '#F1F5F9'}
          stroke={el.stroke || '#64748B'}
          strokeWidth={(el.strokeWidth ?? 0.4) * PX_PER_MM}
          cornerRadius={(el.cornerRadius ?? 0) * PX_PER_MM}
          draggable
          onClick={onSelect}
          onTap={onSelect}
          onDragEnd={(e) => {
            onChange({
              x: Number((e.target.x() / PX_PER_MM).toFixed(1)),
              y: Number((e.target.y() / PX_PER_MM).toFixed(1)),
            });
          }}
          onTransformEnd={(e) => {
            const node = e.target;
            const scaleX = node.scaleX();
            const scaleY = node.scaleY();
            node.scaleX(1);
            node.scaleY(1);
            onChange({
              x: Number((node.x() / PX_PER_MM).toFixed(1)),
              y: Number((node.y() / PX_PER_MM).toFixed(1)),
              width: Math.max(4, Number(((node.width() * scaleX) / PX_PER_MM).toFixed(1))),
              height: Math.max(4, Number(((node.height() * scaleY) / PX_PER_MM).toFixed(1))),
            });
          }}
        />
        {el.isPhotoSlot && (
          <Text
            x={el.x * PX_PER_MM}
            y={el.y * PX_PER_MM + (el.height * PX_PER_MM) / 2 - 7}
            width={el.width * PX_PER_MM}
            text="PHOTO SLOT"
            fontSize={10}
            fontStyle="bold"
            fill="#64748B"
            align="center"
            listening={false}
          />
        )}
      </>
    );
  }

  return (
    <KonvaImage
      id={el.id}
      image={img}
      x={el.x * PX_PER_MM}
      y={el.y * PX_PER_MM}
      width={el.width * PX_PER_MM}
      height={el.height * PX_PER_MM}
      cornerRadius={(el.cornerRadius ?? 0) * PX_PER_MM}
      opacity={el.opacity ?? 1}
      draggable
      onClick={onSelect}
      onTap={onSelect}
      onDragEnd={(e) => {
        onChange({
          x: Number((e.target.x() / PX_PER_MM).toFixed(1)),
          y: Number((e.target.y() / PX_PER_MM).toFixed(1)),
        });
      }}
      onTransformEnd={(e) => {
        const node = e.target;
        const scaleX = node.scaleX();
        const scaleY = node.scaleY();
        node.scaleX(1);
        node.scaleY(1);
        onChange({
          x: Number((node.x() / PX_PER_MM).toFixed(1)),
          y: Number((node.y() / PX_PER_MM).toFixed(1)),
          width: Math.max(4, Number(((node.width() * scaleX) / PX_PER_MM).toFixed(1))),
          height: Math.max(4, Number(((node.height() * scaleY) / PX_PER_MM).toFixed(1))),
        });
      }}
    />
  );
}

interface Props {
  template: IdTemplate;
  onSave: (tpl: IdTemplate) => Promise<void>;
  onCancel: () => void;
}

export function TemplateCanvasEditor({ template, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState<IdTemplate>(() => structuredClone(template));
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const stageRef = useRef<Konva.Stage>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentSide = side === 'front' ? draft.front : draft.back;
  const selectedEl = currentSide.elements.find((e) => e.id === selectedId) ?? null;
  const isDirty = !saving && JSON.stringify(draft) !== JSON.stringify(template);
  useBeforeUnload(isDirty);

  useEffect(() => {
    const tr = trRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;
    if (selectedId) {
      const node = stage.findOne(`#${selectedId}`);
      if (node) {
        tr.nodes([node]);
        tr.getLayer()?.batchDraw();
        return;
      }
    }
    tr.nodes([]);
    tr.getLayer()?.batchDraw();
  }, [selectedId, side, currentSide.elements]);

  const updateElements = (updater: (els: TemplateElement[]) => TemplateElement[]) => {
    setDraft((prev) => ({
      ...prev,
      [side]: {
        ...prev[side],
        elements: updater(prev[side].elements),
      },
    }));
  };

  const patchElement = (id: string, patch: Partial<TemplateElement>) => {
    updateElements((els) =>
      els.map((el) => (el.id === id ? ({ ...el, ...patch } as TemplateElement) : el))
    );
  };

  const addElement = (el: TemplateElement) => {
    updateElements((els) => [...els, el]);
    setSelectedId(el.id);
  };

  const addText = () => {
    addElement({
      id: `txt-${crypto.randomUUID().slice(0, 6)}`,
      name: 'Text Field',
      type: 'text',
      x: 5,
      y: 10,
      width: draft.widthMm - 10,
      height: 6,
      text: 'Sample Text',
      fontSizePt: 8,
      fontFamily: 'Helvetica',
      fontStyle: 'bold',
      fill: '#0F172A',
      align: 'center',
    });
  };

  const addRect = () => {
    addElement({
      id: `rect-${crypto.randomUUID().slice(0, 6)}`,
      name: 'Shape / Banner',
      type: 'rect',
      x: 0,
      y: 0,
      width: draft.widthMm,
      height: 12,
      fill: '#0038A8',
    });
  };

  const addPhotoSlot = () => {
    addElement({
      id: `photo-${crypto.randomUUID().slice(0, 6)}`,
      name: 'Learner Photo',
      type: 'image',
      x: Math.round((draft.widthMm - 26) / 2),
      y: 22,
      width: 26,
      height: 30,
      cornerRadius: 2,
      stroke: '#0038A8',
      strokeWidth: 0.5,
      isPhotoSlot: true,
    });
  };

  const addQr = () => {
    addElement({
      id: `qr-${crypto.randomUUID().slice(0, 6)}`,
      name: 'LRN QR Code',
      type: 'qrcode',
      x: Math.round((draft.widthMm - 18) / 2),
      y: Math.round(draft.heightMm - 25),
      width: 18,
      height: 18,
      binding: 'lrn',
      fgColor: '#0F172A',
      bgColor: '#FFFFFF',
    });
  };

  const handleAssetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { r2Key } = await api.uploadAsset(file);
      addElement({
        id: `img-${crypto.randomUUID().slice(0, 6)}`,
        name: file.name,
        type: 'image',
        x: 4,
        y: 4,
        width: 14,
        height: 14,
        r2Key,
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const moveLayer = (dir: -1 | 1) => {
    if (!selectedId) return;
    updateElements((els) => {
      const idx = els.findIndex((e) => e.id === selectedId);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= els.length) return els;
      const copy = [...els];
      [copy[idx], copy[next]] = [copy[next], copy[idx]];
      return copy;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  };

  const stageW = draft.widthMm * PX_PER_MM;
  const stageH = draft.heightMm * PX_PER_MM;

  return (
    <div className="flex flex-col gap-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            aria-label="Template Name"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <select
            value={draft.orientation}
            onChange={(e) => {
              const orientation = e.target.value as 'portrait' | 'landscape';
              setDraft({
                ...draft,
                orientation,
                widthMm: orientation === 'portrait' ? 54 : 86,
                heightMm: orientation === 'portrait' ? 86 : 54,
              });
            }}
            aria-label="Card Orientation"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
          >
            <option value="portrait">Portrait (54 × 86 mm)</option>
            <option value="landscape">Landscape (86 × 54 mm)</option>
          </select>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => {
                setSide('front');
                setSelectedId(null);
              }}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                side === 'front' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Front Side
            </button>
            <button
              type="button"
              onClick={() => {
                setSide('back');
                setSelectedId(null);
              }}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                side === 'back' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              Back Side
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Template'}
          </button>
        </div>
      </div>

      {/* Editor Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left Palette */}
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-3">
          <h3 className="text-xs font-bold tracking-wider text-slate-500 uppercase">Add Elements</h3>
          <button
            type="button"
            onClick={addText}
            className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Type className="h-4 w-4 text-blue-600" />
            Text / Learner Field
          </button>
          <button
            type="button"
            onClick={addPhotoSlot}
            className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <UserSquare2 className="h-4 w-4 text-emerald-600" />
            Learner Photo Slot
          </button>
          <button
            type="button"
            onClick={addRect}
            className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Square className="h-4 w-4 text-indigo-600" />
            Banner / Shape
          </button>
          <button
            type="button"
            onClick={addQr}
            className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <QrCode className="h-4 w-4 text-slate-700" />
            LRN QR Code
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 rounded-lg border border-dashed border-blue-300 bg-blue-50/50 px-3 py-2 text-left text-sm font-medium text-blue-700 hover:bg-blue-50"
          >
            <ImagePlus className="h-4 w-4" />
            {uploading ? 'Uploading to R2...' : 'Upload Logo / Signature'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleAssetUpload}
            className="hidden"
          />

          <div className="mt-3 border-t border-slate-200 pt-3">
            <label className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Card Background</span>
              <input
                type="color"
                value={currentSide.backgroundColor}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    [side]: { ...prev[side], backgroundColor: e.target.value },
                  }))
                }
                className="h-7 w-10 cursor-pointer rounded border border-slate-300"
              />
            </label>
          </div>
        </div>

        {/* Center Canvas */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-100 p-6 lg:col-span-5">
          <div className="mb-2 text-xs font-medium text-slate-500">
            Drag & resize elements ({draft.widthMm} × {draft.heightMm} mm)
          </div>
          <div className="overflow-hidden rounded-lg bg-white shadow-lg ring-1 ring-slate-300">
            <Stage
              ref={stageRef}
              width={stageW}
              height={stageH}
              onMouseDown={(e) => {
                if (e.target === e.target.getStage() || e.target.id() === 'canvas-bg') {
                  setSelectedId(null);
                }
              }}
            >
              <Layer>
                <Rect
                  id="canvas-bg"
                  x={0}
                  y={0}
                  width={stageW}
                  height={stageH}
                  fill={currentSide.backgroundColor}
                />
                {currentSide.elements.map((el) => {
                  if (el.type === 'rect') {
                    return (
                      <Rect
                        key={el.id}
                        id={el.id}
                        x={el.x * PX_PER_MM}
                        y={el.y * PX_PER_MM}
                        width={el.width * PX_PER_MM}
                        height={el.height * PX_PER_MM}
                        fill={el.fill}
                        stroke={el.stroke}
                        strokeWidth={(el.strokeWidth ?? 0) * PX_PER_MM}
                        cornerRadius={(el.cornerRadius ?? 0) * PX_PER_MM}
                        draggable
                        onClick={() => setSelectedId(el.id)}
                        onTap={() => setSelectedId(el.id)}
                        onDragEnd={(e) =>
                          patchElement(el.id, {
                            x: Number((e.target.x() / PX_PER_MM).toFixed(1)),
                            y: Number((e.target.y() / PX_PER_MM).toFixed(1)),
                          })
                        }
                        onTransformEnd={(e) => {
                          const node = e.target;
                          const sx = node.scaleX();
                          const sy = node.scaleY();
                          node.scaleX(1);
                          node.scaleY(1);
                          patchElement(el.id, {
                            x: Number((node.x() / PX_PER_MM).toFixed(1)),
                            y: Number((node.y() / PX_PER_MM).toFixed(1)),
                            width: Math.max(2, Number(((node.width() * sx) / PX_PER_MM).toFixed(1))),
                            height: Math.max(0.4, Number(((node.height() * sy) / PX_PER_MM).toFixed(1))),
                          });
                        }}
                      />
                    );
                  }
                  if (el.type === 'text') {
                    const fontSizePx = el.fontSizePt * 0.352778 * PX_PER_MM;
                    return (
                      <Text
                        key={el.id}
                        id={el.id}
                        x={el.x * PX_PER_MM}
                        y={el.y * PX_PER_MM}
                        width={el.width * PX_PER_MM}
                        text={el.binding ? `{{${el.binding}}}` : el.text}
                        fontSize={fontSizePx}
                        fontFamily={el.fontFamily}
                        fontStyle={el.fontStyle}
                        fill={el.fill}
                        align={el.align}
                        draggable
                        onClick={() => setSelectedId(el.id)}
                        onTap={() => setSelectedId(el.id)}
                        onDragEnd={(e) =>
                          patchElement(el.id, {
                            x: Number((e.target.x() / PX_PER_MM).toFixed(1)),
                            y: Number((e.target.y() / PX_PER_MM).toFixed(1)),
                          })
                        }
                        onTransformEnd={(e) => {
                          const node = e.target;
                          const sx = node.scaleX();
                          node.scaleX(1);
                          node.scaleY(1);
                          patchElement(el.id, {
                            x: Number((node.x() / PX_PER_MM).toFixed(1)),
                            y: Number((node.y() / PX_PER_MM).toFixed(1)),
                            width: Math.max(5, Number(((node.width() * sx) / PX_PER_MM).toFixed(1))),
                          });
                        }}
                      />
                    );
                  }
                  if (el.type === 'image') {
                    return (
                      <CanvasImageNode
                        key={el.id}
                        el={el}
                        onSelect={() => setSelectedId(el.id)}
                        onChange={(patch) => patchElement(el.id, patch)}
                      />
                    );
                  }
                  if (el.type === 'qrcode') {
                    return (
                      <CanvasQrNode
                        key={el.id}
                        el={el}
                        onSelect={() => setSelectedId(el.id)}
                        onChange={(patch) => patchElement(el.id, patch)}
                      />
                    );
                  }
                  return null;
                })}
                <Transformer ref={trRef} rotateEnabled={false} />
              </Layer>
            </Stage>
          </div>
        </div>

        {/* Right Properties Inspector */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-4">
          <h3 className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Element Properties
          </h3>
          {!selectedEl ? (
            <p className="text-sm text-slate-500">
              Click any element on the card canvas to edit its properties, data binding, or layer order.
            </p>
          ) : (
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">{selectedEl.name}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Send Backward"
                    onClick={() => moveLayer(-1)}
                    className="rounded border border-slate-200 p-1 hover:bg-slate-50"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Bring Forward"
                    onClick={() => moveLayer(1)}
                    className="rounded border border-slate-200 p-1 hover:bg-slate-50"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete Element"
                    onClick={() => {
                      updateElements((els) => els.filter((e) => e.id !== selectedEl.id));
                      setSelectedId(null);
                    }}
                    className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-600">
                  X (mm)
                  <input
                    type="number"
                    step="0.5"
                    value={selectedEl.x}
                    onChange={(e) => patchElement(selectedEl.id, { x: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Y (mm)
                  <input
                    type="number"
                    step="0.5"
                    value={selectedEl.y}
                    onChange={(e) => patchElement(selectedEl.id, { y: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Width (mm)
                  <input
                    type="number"
                    step="0.5"
                    value={selectedEl.width}
                    onChange={(e) => patchElement(selectedEl.id, { width: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Height (mm)
                  <input
                    type="number"
                    step="0.5"
                    value={selectedEl.height}
                    onChange={(e) => patchElement(selectedEl.id, { height: Number(e.target.value) })}
                    className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                </label>
              </div>

              {selectedEl.type === 'text' && (
                <>
                  <label className="text-xs text-slate-600">
                    Bind to SF1 Field
                    <select
                      value={selectedEl.binding ?? ''}
                      onChange={(e) =>
                        patchElement(selectedEl.id, {
                          binding: (e.target.value || undefined) as StudentFieldKey | undefined,
                        })
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1.5 text-xs"
                    >
                      <option value="">-- Static Text --</option>
                      {Object.entries(STUDENT_FIELD_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!selectedEl.binding && (
                    <label className="text-xs text-slate-600">
                      Static Text
                      <input
                        type="text"
                        value={selectedEl.text}
                        onChange={(e) => patchElement(selectedEl.id, { text: e.target.value })}
                        className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                    </label>
                  )}
                  <div className="grid grid-cols-3 gap-2">
                    <label className="text-xs text-slate-600">
                      Size (pt)
                      <input
                        type="number"
                        step="0.5"
                        value={selectedEl.fontSizePt}
                        onChange={(e) =>
                          patchElement(selectedEl.id, { fontSizePt: Number(e.target.value) })
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                    </label>
                    <label className="text-xs text-slate-600">
                      Style
                      <select
                        value={selectedEl.fontStyle}
                        onChange={(e) =>
                          patchElement(selectedEl.id, {
                            fontStyle: e.target.value as TextElement['fontStyle'],
                          })
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs"
                      >
                        <option value="normal">Normal</option>
                        <option value="bold">Bold</option>
                        <option value="italic">Italic</option>
                      </select>
                    </label>
                    <label className="text-xs text-slate-600">
                      Align
                      <select
                        value={selectedEl.align}
                        onChange={(e) =>
                          patchElement(selectedEl.id, {
                            align: e.target.value as TextElement['align'],
                          })
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs"
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                  </div>
                  <label className="flex items-center justify-between text-xs text-slate-600">
                    <span>Text Color</span>
                    <input
                      type="color"
                      value={selectedEl.fill}
                      onChange={(e) => patchElement(selectedEl.id, { fill: e.target.value })}
                      className="h-7 w-10 rounded border border-slate-300"
                    />
                  </label>
                </>
              )}

              {selectedEl.type === 'rect' && (
                <>
                  <label className="flex items-center justify-between text-xs text-slate-600">
                    <span>Fill Color</span>
                    <input
                      type="color"
                      value={(selectedEl as RectElement).fill}
                      onChange={(e) => patchElement(selectedEl.id, { fill: e.target.value })}
                      className="h-7 w-10 rounded border border-slate-300"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    Corner Radius (mm)
                    <input
                      type="number"
                      step="0.5"
                      value={(selectedEl as RectElement).cornerRadius ?? 0}
                      onChange={(e) =>
                        patchElement(selectedEl.id, { cornerRadius: Number(e.target.value) })
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                    />
                  </label>
                </>
              )}

              {selectedEl.type === 'qrcode' && (
                <label className="text-xs text-slate-600">
                  QR Value Binding
                  <select
                    value={(selectedEl as QrElement).binding}
                    onChange={(e) =>
                      patchElement(selectedEl.id, {
                        binding: e.target.value as 'lrn' | 'full_name',
                      })
                    }
                    className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
                  >
                    <option value="lrn">Learner LRN</option>
                    <option value="full_name">Learner Full Name</option>
                  </select>
                </label>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
