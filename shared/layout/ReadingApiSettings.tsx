import React, { useState, useSyncExternalStore } from 'react';
import { connectReadingApi, forgetReadingConnection, hasReadingConnection, isReadingApiRemembered, readingCatalog, rememberReadingConnection, subscribeReadingConnection } from '@/services/readingConnection';
import { type ReadingConnectionId } from '@/shared/readingModels';
import { useAppLanguage } from '@/shared/i18n/appLanguage';

const providers: Record<ReadingConnectionId, string> = {
  deepseek: 'DeepSeek', openai: 'OpenAI', anthropic: 'Anthropic · Claude', google: 'Google · Gemini',
  bytedance: '火山方舟 · 豆包（北京）', alibaba: '阿里云百炼 · 通义千问（北京）', gateway: 'Vercel AI Gateway',
};
export function ReadingApiSettings() {
  const { text } = useAppLanguage();
  useSyncExternalStore(subscribeReadingConnection, readingCatalog);
  const [provider, setProvider] = useState<ReadingConnectionId>('deepseek');
  const name = providers[provider];
  const [key, setKey] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function connect(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !key.trim()) return;
    setBusy(true);
    setError('');
    try {
      await connectReadingApi(provider, key.trim(), remember);
      setKey('');
    } catch (e) {
      if (hasReadingConnection(provider)) setKey('');
      setError(e instanceof Error && e.message === 'storage'
        ? text('已在当前标签页接入，但浏览器未能保存密钥。请检查网站存储权限后重试。', 'Connected for this tab. Check site storage permissions to save the key.')
        : e instanceof Error && e.message === 'unauthorized'
        ? text(name + ' 未接受这枚密钥，请确认厂商、地区和权限。', name + ' rejected this key. Check the provider, region and permissions.')
        : e instanceof Error && e.message === 'no_models'
        ? text('这枚密钥的目录里没有可用于领读的模型。', 'This key has no compatible reading models.')
        : text('暂时无法验证连接或读取模型目录，请重试。', 'Could not verify the connection or load models. Try again.'));
    } finally { setBusy(false); }
  }
  async function updateSavedKey(action: 'remember' | 'forget') {
    setBusy(true);
    setError('');
    try {
      if (action === 'remember') await rememberReadingConnection(provider);
      else await forgetReadingConnection(provider);
    } catch {
      setError(text('浏览器未能更新已保存的密钥，请检查网站存储权限后重试。', 'Could not update the saved key. Check site storage permissions and retry.'));
    } finally { setBusy(false); }
  }
  return <section className="rounded-xl border border-stone-200 bg-white p-4 space-y-3">
    <h3 className="font-bold">{text('领读模型 API', 'Reading model API')}</h3>
    <label className="flex flex-wrap items-center gap-3 text-sm">{text('服务商', 'Provider')}
      <select disabled={busy} value={provider} onChange={e => {
        setKey(''); setError(''); setProvider(e.target.value as ReadingConnectionId);
      }} className="rounded-md border px-3 py-2">
        {(Object.keys(providers) as ReadingConnectionId[]).map(id => <option key={id} value={id}>
          {providers[id]}{hasReadingConnection(id) ? text(' · 已接入', ' · Connected') : ''}
        </option>)}
      </select>
    </label>
    {hasReadingConnection(provider) ? <>
      <p role="status" className="text-sm">{text('已接入 ' + name + '。在领读的「本轮模型」里选择型号。', 'Connected to ' + name + '. Choose a model in the reader.')}</p>
      <p className="text-xs text-stone-500">{isReadingApiRemembered(provider)
        ? text('已记住密钥。下次用这个浏览器打开时，可直接选择模型。', 'Key saved. Your models will be available next time you open this browser.')
        : text('当前连接仅在此标签页有效。', 'This connection lasts for this tab.')}</p>
      <div className="flex gap-2">
        {!isReadingApiRemembered(provider) && <button type="button" disabled={busy} onClick={() => void updateSavedKey('remember')} className="rounded-md border px-3 py-2 text-sm">{text('在此设备记住密钥', 'Remember key on this device')}</button>}
        <button type="button" disabled={busy} onClick={() => void updateSavedKey('forget')} className="rounded-md border px-3 py-2 text-sm">{isReadingApiRemembered(provider)
          ? text('忘记密钥并断开', 'Forget key and disconnect') : text('断开此连接', 'Disconnect this provider')}</button>
      </div>
    </> : <>
      <p className="text-sm">{text('填写 ' + name + ' 的 API Key。验证时只读取模型目录，领读时由该账户结算。', 'Enter your ' + name + ' API key. Connecting checks access to the model catalog. Reading usage is billed to that account.')}</p>
      <form className="flex flex-wrap items-center gap-2" onSubmit={connect}>
        <input type="password" aria-label={name + ' API key'} placeholder={name + ' API key'} value={key}
          autoComplete="off" spellCheck={false} disabled={busy} maxLength={512} onChange={e => setKey(e.target.value)}
          className="min-w-0 flex-1 rounded-md border px-3 py-2 text-sm" />
        <button disabled={busy || !key.trim()} className="rounded-md bg-emerald-900 px-3 py-2 text-sm text-white disabled:opacity-50">
          {busy ? text('验证中…', 'Verifying…') : text('验证并接入', 'Verify and connect')}
        </button>
        <label className="flex basis-full items-center gap-2 text-sm">
          <input type="checkbox" checked={remember} disabled={busy} onChange={e => setRemember(e.target.checked)} />
          {text('在此设备记住密钥', 'Remember key on this device')}
        </label>
      </form>
      {provider === 'gateway' && <a href="https://vercel.com/d?to=%2F%5Bteam%5D%2F~%2Fai-gateway%2Fapi-keys" target="_blank" rel="noreferrer" className="inline-block text-sm underline">{text('获取网关密钥', 'Get a gateway key')}</a>}
    </>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>;
}
