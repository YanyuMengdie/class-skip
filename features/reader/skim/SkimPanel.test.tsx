import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLanguageProvider } from '@/shared/i18n/appLanguage';
import { SkimPanel } from './SkimPanel';

// This client-only reader subscribes to the model picker without a server snapshot.
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof React>(),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
vi.mock('@/services/geminiService', () => ({}));
vi.mock('@/lib/pdf/pdfUtils', () => ({}));
vi.mock('./SourceFigure', () => ({ SourceFigure: () => null }));

function renderReader(overrides: Partial<React.ComponentProps<typeof SkimPanel>>) {
  vi.stubGlobal('navigator', { language: 'zh-CN', onLine: true });
  const noop = () => {};
  return renderToStaticMarkup(
    <AppLanguageProvider>
      <SkimPanel studyMap={null} isLoading={false} fullText="Lecture" onSwitchToDeep={noop}
        messages={[]} setMessages={noop} stage="reading" setStage={noop} quizData={null} setQuizData={noop}
        topHeight={50} setTopHeight={noop} focusMode={false} setFocusMode={noop} docType="STEM"
        moduleCount={3} setModuleCount={noop} skimPace="module" setSkimPace={noop}
        contentType="lecture" onContentTypeChange={noop} totalPages={31}
        pageRangeStart={null} pageRangeEnd={null} setPageRangeStart={noop} setPageRangeEnd={noop}
        studyStyle="records" onStudyStyleChange={noop} onReadingRouteChange={noop}
        onRecordDeckChange={noop} {...overrides} />
    </AppLanguageProvider>
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('restoring a reading session', () => {
  it.each([false, true])('offers a retry when the section list and transient error are gone (mobile=%s)', mobile => {
    const html = renderReader({ mobile });
    expect(html).toContain('分段目录尚未生成');
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>(?:(?!<\/button>).)*重新生成分段/);
    expect(html).not.toMatch(/知识准备|连续领读|学习地图|开始领读|<textarea/);
  });

  it('keeps previous messages readable without allowing a send into the wrong conversation', () => {
    const html = renderReader({ messages: [{ role: 'user', text: '上次的提问', timestamp: 1 }] });
    expect(html).toContain('上次的提问');
    expect(html).toContain('重新生成分段');
    expect(html).not.toMatch(/编辑并重发|<textarea/);
  });

  it('keeps continuous reading controls available even when no messages have arrived', () => {
    const html = renderReader({ studyStyle: 'continuous' });
    expect(html).toContain('连续领读');
    expect(html).toContain('学习地图');
    expect(html).toContain('开始领读');
    expect(html).toContain('<textarea');
    expect(html).not.toMatch(/知识准备|重新生成分段/);
  });

  it('preserves the optional prerequisite checklist before reading begins', () => {
    const html = renderReader({
      stage: 'diagnosis',
      studyMap: { topic: '前置概念', prerequisites: [], initialBriefing: '' },
    });
    expect(html).toContain('阅读前准备');
    expect(html).toContain('我已掌握，直接开始全文导读');
    expect(html).not.toContain('重新生成分段');
  });
});
