import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { Image as ImageIcon, Coffee, X, Download, StickyNote, GripHorizontal, Minus, Plus, Scaling, Move, Bold, ZoomIn, ZoomOut, Maximize2, ChevronDown, Loader2, Sparkles } from 'lucide-react';
import { Slide, SlideAnnotation } from '@/types';
import { plainTextToHtmlWithSupSub } from '@/features/reader/lib/textUtils';
import { DocumentSearch, SearchButton, type SearchDocument } from '../document-search/DocumentSearch';
import type { SearchHit } from '../document-search/search';
import './slideViewer.css';

interface SlideViewerProps {
  documentSearch?: SearchDocument;
  slide: Slide | undefined;
  annotations: SlideAnnotation[];
  onAddAnnotation: (text: string, x: number, y: number) => void;
  onUpdateAnnotation: (id: string, updates: Partial<SlideAnnotation>) => void;
  onDeleteAnnotation: (id: string) => void;
  onExportPDF: () => void;
  onAutoHandout?: () => void;
  isExporting?: boolean;
  onRequestUpload?: () => void;
  isImmersive?: boolean;
  leftPanelRef?: React.RefObject<HTMLDivElement>; // 左侧面板的 ref，用于扩大拖拽范围
}

const COLORS = [
  { hex: '#111827', name: 'Dark' },   // slate-900
  { hex: '#f59e0b', name: 'Amber' },  // amber-500
  { hex: '#ec4899', name: 'Pink' },   // pink-500
  { hex: '#3b82f6', name: 'Blue' },   // blue-500
];

const normalizeHtmlLineBreaks = (html: string): string => (
  html.replace(/<br\s*\/?>|&lt;br\s*\/?&gt;/gi, '\n')
);

const richAnnotationClassName = [
  'w-full h-full',
  '[&_table]:w-full [&_table]:border-collapse [&_table]:table-fixed',
  '[&_thead]:bg-stone-100',
  '[&_th]:border-b [&_th]:border-stone-300 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:align-top',
  '[&_td]:border-b [&_td]:border-stone-200 [&_td]:px-3 [&_td]:py-3 [&_td]:align-top',
  '[&_th]:break-words [&_td]:break-words',
  '[&_p]:mb-2 [&_p:last-child]:mb-0',
].join(' ');

export const SlideViewer: React.FC<SlideViewerProps> = ({ 
  documentSearch,
  slide, 
  annotations = [], 
  onAddAnnotation, 
  onUpdateAnnotation, 
  onDeleteAnnotation,
  onExportPDF,
  onAutoHandout,
  isExporting = false,
  onRequestUpload: _onRequestUpload,
  isImmersive = false,
  leftPanelRef
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const targetNoteRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [target, setTarget] = useState<SearchHit | null>(null);
  const targetId = searchOpen && target?.page === slide?.pageNumber ? target?.noteId : undefined;
  useEffect(() => { setSearchOpen(false); setTarget(null); }, [documentSearch?.documentKey]);
  useEffect(() => {
    if (!searchOpen || target?.page !== slide?.pageNumber) setTarget(null);
  }, [searchOpen, slide?.pageNumber, target]);
  const [contentSize, setContentSize] = useState({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState<{ source: string; width: number; height: number } | null>(null);
  
  // Interaction State
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  // Zoom State
  const [zoom, setZoom] = useState(1);

  // Editing State
  const [editingId, setEditingId] = useState<string | null>(null);
  
  // Refs
  const dragStartMouse = useRef({ x: 0, y: 0 });
  const initialNote = useRef({ x: 0, y: 0, w: 0, h: 0 });
  const editorRef = useRef<HTMLDivElement | null>(null);

  // Reset zoom when slide changes or immersive mode changes
  useEffect(() => {
    setZoom(1);
  }, [slide, isImmersive]);

  // Fit the normal view to the space remaining after the toolbar and comments.
  // The image and annotation layer use the same measured dimensions.
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content || isImmersive || !slide) return;
    const recordSize = (width: number, height: number) => {
      const next = { width: Math.max(0, width), height: Math.max(0, height) };
      setContentSize(previous => previous.width === next.width && previous.height === next.height ? previous : next);
    };
    const styles = getComputedStyle(content);
    recordSize(
      content.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight),
      content.clientHeight - parseFloat(styles.paddingTop) - parseFloat(styles.paddingBottom),
    );
    const observer = new ResizeObserver(([entry]) => {
      if (entry) recordSize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [isImmersive, Boolean(slide)]);

  const currentImageSize = imageSize?.source === slide?.imageUrl ? imageSize : null;
  useLayoutEffect(() => {
    if (!target || !searchOpen || target.page !== slide?.pageNumber || !currentImageSize) return;
    const viewer = viewerRef.current;
    const content = contentRef.current;
    if (!viewer || !content) return;
    const scroller = isImmersive ? viewer : content;
    const note = targetNoteRef.current;
    if (!note) {
      scroller.scrollTo(0, 0);
      return;
    }
    const top = content.getBoundingClientRect().top + scroller.scrollTop;
    const rect = note.getBoundingClientRect();
    const visible = viewer.getBoundingClientRect().bottom - top;
    scroller.scrollTo({
      top: rect.top + scroller.scrollTop - top - Math.max(0, (visible - rect.height) / 2),
      left: rect.left + scroller.scrollLeft - viewer.getBoundingClientRect().left - Math.max(0, (viewer.clientWidth - rect.width) / 2),
    });
  }, [target, slide, searchOpen, currentImageSize, contentSize, zoom, isImmersive]);
  const fittedSize = currentImageSize && contentSize.width > 0 && contentSize.height > 0
    ? (() => {
        const scale = Math.min(contentSize.width / currentImageSize.width, contentSize.height / currentImageSize.height);
        return { width: currentImageSize.width * scale, height: currentImageSize.height * scale };
      })()
    : null;

  // 初始化编辑内容：只在进入编辑模式时设置一次
  useEffect(() => {
    if (editingId && editorRef.current) {
      const currentNote = annotations.find(n => n.id === editingId);
      if (currentNote && editorRef.current.innerHTML !== currentNote.text) {
        editorRef.current.innerHTML = normalizeHtmlLineBreaks(currentNote.text);
      }
      // 聚焦并移动光标到末尾
      editorRef.current.focus();
      const range = document.createRange();
      range.selectNodeContents(editorRef.current);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }, [editingId, annotations]);

  // --- DROP ZONE ---
  const handleDragEnter = (e: React.DragEvent) => { e.preventDefault(); setIsDragOver(true); };
  const handleDragLeave = (e: React.DragEvent) => { e.preventDefault(); setIsDragOver(false); };
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setIsDragOver(true); };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (!slide || !containerRef.current) return;
    
    // 优先获取 HTML 格式，如果没有则使用纯文本（并保留上标/下标如 ⁺⁻）
    let content = e.dataTransfer.getData("text/html");
    const plainText = e.dataTransfer.getData("text/plain");
    
    if (!content && plainText) {
      // 若无 HTML，将纯文本转为 HTML：保留换行，且将 Unicode 上标/下标转为 <sup>/<sub>，与「选中平移」格式一致
      content = plainTextToHtmlWithSupSub(plainText);
    }
    
    if (!content) return;

    // We need to calculate position relative to the SCALED content
    const rect = containerRef.current.getBoundingClientRect();
    
    // Position inside the element (0-width, 0-height)
    // Even if scaled, the internal percentage logic works if we map correctly
    // The drop event gives client coordinates. The rect gives visual coordinates.
    // The relative position inside visual rect is (client - rect.left).
    // Percentage = (relative / rect.width) * 100.
    // This works perfectly regardless of CSS transform or scale!
    
    const x = Math.max(5, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(5, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100));
    onAddAnnotation(content, x, y);
  };

  // --- ZOOM CONTROLS ---
  const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 3));
  const handleZoomOut = () => setZoom(prev => Math.max(prev - 0.25, 0.5));
  const handleFitWidth = () => setZoom(1);

  // --- ANNOTATION DRAG/RESIZE LOGIC ---
  const handleDragStart = (e: React.MouseEvent, note: SlideAnnotation) => {
    if (e.button !== 0) return;
    if (editingId === note.id) return;
    
    e.stopPropagation();
    
    setActiveNoteId(note.id);
    setIsResizing(false);

    if (editingId && editingId !== note.id) {
        saveEdit(); 
    }

    dragStartMouse.current = { x: e.clientX, y: e.clientY };
    initialNote.current = { x: note.x, y: note.y, w: note.width || 240, h: note.height || 100 };

    const onMove = (ev: MouseEvent) => {
        // Stored percentages belong to the actual page, even when the desk is wider.
        const dragContainer = containerRef.current;
        if (!dragContainer) return;
        
        const rect = dragContainer.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        
        const deltaX = ev.clientX - dragStartMouse.current.x;
        const deltaY = ev.clientY - dragStartMouse.current.y;
        
        // Convert pixel delta to percentage based on CURRENT VISUAL SIZE
        // This ensures dragging feels 1:1 with mouse movement even when zoomed
        const deltaXPercent = (deltaX / rect.width) * 100;
        const deltaYPercent = (deltaY / rect.height) * 100;
        
        let newX = initialNote.current.x + deltaXPercent;
        let newY = initialNote.current.y + deltaYPercent;
        
        // 拖拽范围限制：
        // - 左右（X）：严格限制在分界线左边，不能超过（0% 到 95%）
        // - 上下（Y）：可以自由拖拽，扩大范围（-20% 到 120%），不限于 slide 周围
        if (leftPanelRef?.current) {
          // 使用左侧面板时：左右严格限制，上下扩大范围
          newX = Math.max(0, Math.min(95, newX)); // 左右不能超过分界线
          newY = Math.max(-20, Math.min(120, newY)); // 上下可以更大范围
        } else {
          // 不使用左侧面板时：保持原有逻辑
          newX = Math.max(0, Math.min(95, newX));
          newY = Math.max(0, Math.min(95, newY));
        }

        onUpdateAnnotation(note.id, { x: newX, y: newY });
    };

    const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleResizeStart = (e: React.MouseEvent, note: SlideAnnotation) => {
    e.stopPropagation();
    e.preventDefault();
    setActiveNoteId(note.id); 
    setIsResizing(true);
    
    dragStartMouse.current = { x: e.clientX, y: e.clientY };
    initialNote.current = { x: note.x, y: note.y, w: note.width || 240, h: note.height || 100 };

    const onMove = (ev: MouseEvent) => {
        const deltaX = ev.clientX - dragStartMouse.current.x;
        const deltaY = ev.clientY - dragStartMouse.current.y;
        
        // Notes keep pixel dimensions; PDF zoom changes page width, not a CSS scale.
        const newW = Math.max(120, initialNote.current.w + deltaX);
        const newH = Math.max(60, initialNote.current.h + deltaY);
        
        onUpdateAnnotation(note.id, { width: newW, height: newH });
    };

    const onUp = () => {
        setIsResizing(false);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // --- EDITING LOGIC ---
  const handleDoubleClick = (e: React.MouseEvent, note: SlideAnnotation) => {
      e.stopPropagation();
      setEditingId(note.id);
      setActiveNoteId(note.id);
  };

  const saveEdit = () => {
      if (editingId && editorRef.current) {
          onUpdateAnnotation(editingId, { text: editorRef.current.innerHTML });
          setEditingId(null);
      } else if (editingId) {
          setEditingId(null);
      }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          saveEdit();
      }
      // 阻止 Escape 键的默认行为，但允许其他键正常编辑
      if (e.key === 'Escape') {
          e.preventDefault();
          saveEdit();
      }
  };

  const handleEditorInput = () => {
      // 实时更新内容（可选，如果不需要实时更新可以移除）
      // 这里不更新状态，只在保存时更新，避免频繁渲染
  };

  const handleEditorBlur = () => {
      // 失去焦点时自动保存
      if (editingId) {
          saveEdit();
      }
  };

  // --- RICH TEXT HELPERS ---
  const applyStyleToSelection = (type: 'bold' | 'color' | 'fontSize', value?: any): boolean => {
    if (!editorRef.current) return false;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;
    const range = selection.getRangeAt(0);
    if (!editorRef.current.contains(range.commonAncestorContainer)) return false;

    if (type === 'bold') {
        document.execCommand('bold', false);
    } else if (type === 'color') {
        document.execCommand('foreColor', false, value);
    } else if (type === 'fontSize') {
        const span = document.createElement("span");
        span.style.fontSize = `${value}px`;
        try { range.surroundContents(span); } catch (e) { return false; }
    }
    return true;
  };

  // --- TOOLBAR ACTIONS ---
  const handleFontSize = (e: React.MouseEvent, note: SlideAnnotation, delta: number) => {
      e.stopPropagation(); e.preventDefault();
      const isEditingThis = editingId === note.id;
      const currentGlobalSize = note.fontSize || 14;
      const newGlobalSize = Math.max(12, Math.min(48, currentGlobalSize + delta));
      if (isEditingThis) {
          const handled = applyStyleToSelection('fontSize', newGlobalSize);
          if (handled) return;
      }
      onUpdateAnnotation(note.id, { fontSize: newGlobalSize });
  };

  const handleBold = (e: React.MouseEvent, note: SlideAnnotation) => {
      e.stopPropagation(); e.preventDefault();
      const isEditingThis = editingId === note.id;
      if (isEditingThis) {
          const handled = applyStyleToSelection('bold');
          if (handled) return;
      }
      onUpdateAnnotation(note.id, { isBold: !note.isBold });
  };

  const handleColor = (e: React.MouseEvent, note: SlideAnnotation, color: string) => {
      e.stopPropagation(); e.preventDefault();
      const isEditingThis = editingId === note.id;
      if (isEditingThis) {
          const handled = applyStyleToSelection('color', color);
          if (handled) return;
      }
      onUpdateAnnotation(note.id, { color });
  };

  const handleBgClick = () => {
      if (editingId) saveEdit();
      setActiveNoteId(null);
  };

  // Keep the PDF and its annotation layer together; only the surrounding desk
  // and toolbar change between the fitted and immersive layouts.
  const containerClasses = isImmersive
    ? `craft-slide-viewer editorial-pdf-desktop editorial-pdf-desktop--immersive w-full h-full overflow-auto flex flex-col items-center justify-start relative ${isDragOver ? 'editorial-pdf-desktop--drop' : ''}`
    : `craft-slide-viewer editorial-pdf-desktop flex-1 h-full flex flex-col overflow-hidden relative ${isDragOver ? 'editorial-pdf-desktop--drop' : ''}`;

  // If normal mode, we constrain strictly to viewport. If immersive, we allow overflow for zoom.
  // We use `min-h-min` and `min-w-min` in a flex container to allow centering when smaller than viewport,
  // but expansion when larger.
  
  return (
    <div 
        ref={viewerRef}
        className={containerClasses + (searchOpen ? ' has-document-search' : '')}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onMouseDown={handleBgClick} 
    >
      {/* Original-page tools stay outside the image and annotation coordinate layer. */}
      {slide && (
        <div className="reader-pdf-header">
          <div className="editorial-pdf-tools" role="group" aria-label="原文工具">
              <div className="editorial-pdf-source-label"><span>原文</span><span className="editorial-pdf-page-label">第 {slide.pageNumber} 页</span></div>
              <div className="editorial-pdf-tool-actions">
                {documentSearch && <SearchButton open={searchOpen} toggle={() => setSearchOpen(!searchOpen)}/>}
                {isImmersive && (
                    <div className="editorial-pdf-zoom" role="group" aria-label="原文缩放">
                      <button type="button" onClick={handleZoomOut} title="缩小原文" aria-label="缩小原文"><ZoomOut className="w-4 h-4" /></button>
                      <span className="editorial-pdf-zoom-value">{Math.round(zoom * 100)}%</span>
                      <button type="button" onClick={handleZoomIn} title="放大原文" aria-label="放大原文"><ZoomIn className="w-4 h-4" /></button>
                      <span className="editorial-pdf-tool-divider" aria-hidden="true" />
                      <button type="button" onClick={handleFitWidth} title="适合宽度" aria-label="适合宽度"><Maximize2 className="w-4 h-4" /></button>
                    </div>
                )}
                {onAutoHandout && <button type="button" className="editorial-pdf-export" onClick={event => { event.stopPropagation(); onAutoHandout(); }}
                  title="试验：逐页生成解析并自动加入导出讲义" aria-label="自动解析讲义（试验）"><Sparkles className="w-4 h-4"/><span>自动解析</span></button>}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onExportPDF(); }}
                  disabled={isExporting}
                  className="editorial-pdf-export"
                  title="导出复习讲义 PDF：包含原文页面、贴附注释与本页注释"
                  aria-label={isExporting ? '正在导出复习讲义 PDF' : '导出复习讲义 PDF'}
                >
                    {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    <span>{isExporting ? '导出中…' : '导出讲义'}</span>
                </button>
              </div>
          </div>
          {documentSearch && <DocumentSearch key={documentSearch.documentKey} document={documentSearch}
            page={slide.pageNumber} open={searchOpen} onOpenChange={setSearchOpen} onTarget={setTarget}/>}
        </div>
      )}

      {isDragOver && (
          <div className="absolute inset-0 flex items-center justify-center z-40 bg-amber-100/50 backdrop-blur-sm pointer-events-none border-4 border-dashed border-amber-400 m-4 rounded-3xl">
              <div className="bg-white px-6 py-4 rounded-2xl shadow-xl flex items-center space-x-3 text-amber-600 animate-bounce">
                  <StickyNote className="w-8 h-8" />
                  <span className="text-xl font-bold">松手添加笔记</span>
              </div>
          </div>
      )}

      {slide ? (
        // Inner Wrapper for centering and scaling
        <div ref={contentRef} className={`editorial-pdf-content relative transition-transform duration-100 ease-out origin-top ${isImmersive ? 'w-full flex justify-center pb-12' : 'w-full flex items-center justify-center'}`}>
          <div 
            ref={containerRef} 
            className={`craft-pdf-sheet relative bg-white ${isImmersive ? '' : 'editorial-pdf-sheet--fitted'}`}
            style={isImmersive ? { width: `${zoom * 100}%` } : {
              width: fittedSize?.width ?? 0,
              height: fittedSize?.height ?? 0,
              visibility: fittedSize ? 'visible' : 'hidden',
            }}
          >
             <img
              key={slide.imageUrl}
              ref={imageRef}
              src={slide.imageUrl}
              alt={`Slide ${slide.pageNumber}`}
              onLoad={(event) => {
                const image = event.currentTarget;
                if (image !== imageRef.current || !image.naturalWidth || !image.naturalHeight) return;
                setImageSize({ source: slide.imageUrl, width: image.naturalWidth, height: image.naturalHeight });
              }}
              className={`${isImmersive ? 'w-full h-auto' : 'w-full h-full'} object-contain bg-white pointer-events-none select-none block`}
            />

            {annotations.map((note) => {
                const isActive = activeNoteId === note.id;
                const isEditing = editingId === note.id;
                
                // Scale annotation fonts/dimensions inversely if we were transforming, but we are scaling container width.
                // So visual size of font increases with zoom automatically.
                
                return (
                <div
                    key={note.id}
                    data-note-id={note.id}
                    ref={targetId === note.id ? targetNoteRef : undefined}
                    className={`${targetId === note.id ? 'is-search-target ' : ''}absolute rounded-lg shadow-lg border backdrop-blur-sm flex flex-col group transition-[background-color,box-shadow,border-color] ${
                        isActive 
                            ? 'z-50 shadow-2xl ring-2 ring-blue-400 border-amber-300' 
                            : 'z-20 hover:z-30 border-amber-200/50'
                    }`}
                    style={{
                        left: `${note.x}%`,
                        top: `${note.y}%`,
                        width: `${note.width || 240}px`, 
                        height: `${note.height || 100}px`,
                        backgroundColor: 'rgba(255, 252, 235, 0.95)',
                        transform: 'translate(-5px, -5px)', // Center the anchor point slightly
                        cursor: isEditing ? 'text' : 'grab'
                    }}
                    onMouseDown={(e) => handleDragStart(e, note)}
                    onDoubleClick={(e) => handleDoubleClick(e, note)}
                >
                    {/* Toolbar (Visible on Hover or Active) */}
                    {(isActive) && (
                    <div 
                        className="absolute -top-11 left-0 flex items-center space-x-1 bg-slate-800 rounded-lg p-1.5 shadow-xl z-[60]"
                        onMouseDown={(e) => e.stopPropagation()} 
                    >
                        {/* Font Size */}
                        <button onMouseDown={(e) => handleFontSize(e, note, -2)} className="text-white hover:bg-slate-600 p-1 rounded"><Minus className="w-3.5 h-3.5" /></button>
                        <span className="text-xs text-white font-mono w-6 text-center">{note.fontSize || 14}</span>
                        <button onMouseDown={(e) => handleFontSize(e, note, 2)} className="text-white hover:bg-slate-600 p-1 rounded"><Plus className="w-3.5 h-3.5" /></button>
                        
                        <div className="w-px h-4 bg-slate-600 mx-1"></div>

                        {/* Bold */}
                        <button 
                            onMouseDown={(e) => handleBold(e, note)}
                            className={`p-1 rounded ${note.isBold ? 'bg-slate-600 text-white' : 'text-slate-400 hover:text-white'}`}
                        >
                            <Bold className="w-3.5 h-3.5" />
                        </button>
                        
                        <div className="w-px h-4 bg-slate-600 mx-1"></div>

                        {/* Colors */}
                        <div className="flex space-x-1 px-1">
                            {COLORS.map(c => (
                                <button
                                    key={c.name}
                                    onMouseDown={(e) => handleColor(e, note, c.hex)}
                                    className={`w-3 h-3 rounded-full border border-slate-600 ${note.color === c.hex ? 'ring-2 ring-white scale-110' : ''}`}
                                    style={{ backgroundColor: c.hex }}
                                />
                            ))}
                        </div>

                        <div className="w-px h-4 bg-slate-600 mx-1"></div>

                        {/* Delete */}
                        <button onMouseDown={(e) => { e.stopPropagation(); onDeleteAnnotation(note.id); }} className="text-rose-400 hover:bg-rose-900/50 p-1 rounded"><X className="w-3.5 h-3.5" /></button>
                    </div>
                    )}

                    {/* CONTENT */}
                    <div 
                        className="p-3 w-full h-full font-medium leading-relaxed overflow-auto"
                        style={{ 
                            fontSize: `${note.fontSize || 14}px`, 
                            color: note.color || '#111827',
                            fontWeight: note.isBold ? 'bold' : 'normal',
                            lineHeight: '1.5',
                            overflowWrap: 'break-word',
                            wordBreak: 'break-word'
                        }}
                    >
                        {isEditing ? (
                            <div
                                ref={editorRef}
                                contentEditable
                                suppressContentEditableWarning
                                className={`${richAnnotationClassName} bg-transparent focus:outline-none p-0 m-0 border-none cursor-text select-text`}
                                style={{ 
                                    fontSize: 'inherit', 
                                    color: 'inherit',
                                    fontWeight: 'inherit',
                                    lineHeight: 'inherit',
                                    fontFamily: 'inherit',
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                    overflowWrap: 'break-word'
                                }}
                                onKeyDown={handleEditorKeyDown}
                                onInput={handleEditorInput}
                                onBlur={handleEditorBlur}
                                onMouseDown={(e) => e.stopPropagation()}
                                // 移除 dangerouslySetInnerHTML，改用 useEffect 初始化
                            />
                        ) : (
                            <div 
                                className={`${richAnnotationClassName} select-none pointer-events-none`}
                                style={{ 
                                    whiteSpace: 'pre-wrap', 
                                    wordBreak: 'break-word',
                                    overflowWrap: 'break-word',
                                    // 确保 KaTeX 公式不会被拆分
                                    overflow: 'auto'
                                }}
                                dangerouslySetInnerHTML={{ __html: normalizeHtmlLineBreaks(note.text) }} 
                            />
                        )}
                    </div>

                    {/* RESIZE HANDLE */}
                    {!isEditing && (
                        <div 
                            className={`absolute bottom-0 right-0 p-2 cursor-nwse-resize transition-opacity z-[60] hover:bg-amber-100 rounded-tl-lg ${isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                            onMouseDown={(e) => handleResizeStart(e, note)}
                        >
                            <Scaling className="w-4 h-4 text-amber-500 fill-amber-100" />
                        </div>
                    )}
                </div>
                );
            })}
          </div>
        </div>
      ) : (
        <div className="editorial-pdf-empty text-center z-10 flex flex-col items-center gap-8">
          <div className="max-w-md bg-white/60 backdrop-blur-sm p-10 rounded-[32px] border border-white shadow-xl">
            <div className="bg-white p-6 rounded-full shadow-sm inline-block mb-6 ring-8 ring-amber-50">
              <Coffee className="w-12 h-12 text-amber-400" />
            </div>
            <h3 className="text-2xl font-bold text-slate-800 mb-3">还没有课件哦</h3>
            <p className="text-slate-500 mb-6 leading-relaxed">请上传 PDF 开始使用</p>
            <div className="inline-flex items-center px-5 py-2.5 bg-white border border-stone-200 rounded-full text-xs font-bold text-stone-400 shadow-sm">
              支持 PDF, PNG, JPG
            </div>
          </div>
          <p className="text-xs font-semibold text-stone-400 tracking-widest flex items-center gap-1">
            SCROLL DOWN
            <ChevronDown className="w-4 h-4" />
          </p>
        </div>
      )}
    </div>
  );
};
