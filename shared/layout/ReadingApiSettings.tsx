import React, { useState, useSyncExternalStore } from 'react';
import { connectReadingGateway, disconnectReadingGateway, readingCatalog, subscribeReadingConnection } from '@/services/readingConnection';
import { useAppLanguage } from '@/shared/i18n/appLanguage';

export function ReadingApiSettings() {
  const { text } = useAppLanguage();
  const models = useSyncExternalStore(subscribeReadingConnection, readingCatalog);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function connect(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !key.trim()) return;
    setBusy(true);
    setError('');
    try {
      await connectReadingGateway(key.trim());
      setKey('');
    } catch (e) {
      setError(e instanceof Error && e.message === 'unauthorized'
        ? text('网关未接受这枚密钥，请检查后重试。', 'The gateway rejected this key. Check it and try again.')
        : text('暂时无法验证连接或读取模型目录，请重试。', 'Could not verify the connection or load models. Try again.'));
    } finally { setBusy(false); }
  }
  return <section className="rounded-xl border border-stone-200 bg-white p-4 space-y-3">
    <h3 className="font-bold">{text('领读模型 API', 'Reading model API')}</h3>
    {models.length > 0 ? <>
      <p role="status" className="text-sm">{text('已接入 Vercel AI Gateway，可在「本轮模型」选择模型。', 'Connected to Vercel AI Gateway. Choose a model in the reader.')}</p>
      <button type="button" onClick={disconnectReadingGateway} className="rounded-md border px-3 py-2 text-sm">{text('断开连接', 'Disconnect')}</button>
    </> : <>
      <p className="text-sm">{text('用自己的 Vercel AI Gateway 密钥接入 GPT、Claude、Gemini、豆包、DeepSeek 和通义千问。费用由你的网关账户结算。', 'Connect GPT, Claude, Gemini, Doubao, DeepSeek and Qwen with your Vercel AI Gateway key. Usage is billed to your gateway account.')}</p>
      <form className="flex flex-wrap items-center gap-2" onSubmit={connect}>
        <input type="password" aria-label="Vercel AI Gateway API key" placeholder="Vercel AI Gateway API key" value={key}
          autoComplete="off" spellCheck={false} disabled={busy} maxLength={512} onChange={e => setKey(e.target.value)}
          className="min-w-0 flex-1 rounded-md border px-3 py-2 text-sm" />
        <button disabled={busy || !key.trim()} className="rounded-md bg-emerald-900 px-3 py-2 text-sm text-white disabled:opacity-50">
          {busy ? text('验证中…', 'Verifying…') : text('验证并接入', 'Verify and connect')}
        </button>
      </form>
      <a href="https://vercel.com/d?to=%2F%5Bteam%5D%2F~%2Fai-gateway%2Fapi-keys" target="_blank" rel="noreferrer" className="inline-block text-sm underline">{text('获取网关密钥', 'Get a gateway key')}</a>
    </>}
    <p className="text-xs text-stone-500">{text('密钥仅在当前标签页有效。刷新后需要重新接入，模型目录会在接入时更新。', 'The connection lasts for this tab. Reconnect after refreshing to load the current catalog.')}</p>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>;
}
