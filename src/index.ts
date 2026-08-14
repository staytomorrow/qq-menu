import { resolve } from 'node:path'
import {} from '@koishijs/plugin-console'
import { Context, Schema } from 'koishi'

export const name = 'qq-menu'

export const inject = ['console']

export interface Config {}

export const Config: Schema<Config> = Schema.object({})

type QQMenuHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'
type PanelScope = 'c2c' | 'group' | 'channel' | 'dm'

interface QQBotLike {
  sid?: string
  platform?: string
  selfId?: string
  status?: string
  user?: { id?: string; name?: string; username?: string }
  config?: { id?: string }
  http?: (route: string, config: { method: QQMenuHttpMethod; data?: unknown }) => Promise<any>
}

function text(value: unknown): string {
  return String(value ?? '').trim()
}

function getBots(ctx: Context): QQBotLike[] {
  const bots = ctx.bots as unknown
  if (!bots) return []
  try {
    const values = Array.from(bots as Iterable<QQBotLike>)
    if (values.length) return values
  } catch {
    // 兼容以键值对象暴露机器人列表的旧版 Koishi。
  }
  return Object.values(bots) as QQBotLike[]
}

export function listQQMenuBots(ctx: Context): Array<{
  sid: string
  selfId: string
  name: string
  appId: string
  status: string
}> {
  return getBots(ctx)
    .filter(bot => bot?.platform === 'qq')
    .map(bot => ({
      sid: text(bot.sid) || `qq:${text(bot.selfId || bot.user?.id)}`,
      selfId: text(bot.selfId || bot.user?.id),
      name: text(bot.user?.name || bot.user?.username) || 'QQ 机器人',
      appId: text(bot.config?.id),
      status: text(bot.status) || 'unknown',
    }))
}

export function resolveQQMenuBot(ctx: Context, botSid: unknown): QQBotLike {
  const qqBots = getBots(ctx).filter(bot => bot?.platform === 'qq')
  if (!qqBots.length) throw new Error('当前 Koishi 实例没有已连接的 QQ 机器人')

  const requested = text(botSid)
  const bot = requested
    ? qqBots.find(item => [item.sid, item.selfId, item.user?.id].map(text).includes(requested))
    : qqBots[0]
  if (!bot) throw new Error(`未找到 QQ 机器人：${requested}`)
  if (typeof bot.http !== 'function') throw new Error('当前 QQ 机器人未暴露已认证的 HTTP 客户端')
  return bot
}

function unwrapResponse(response: any): any {
  return response?.data ?? response ?? {}
}

export async function requestQQMenuApi(
  ctx: Context,
  botSid: unknown,
  route: string,
  method: QQMenuHttpMethod,
  data?: unknown,
): Promise<any> {
  const bot = resolveQQMenuBot(ctx, botSid)
  const response = await bot.http!(route, { method, data })
  return unwrapResponse(response)
}

function normalizeScope(value: unknown): PanelScope {
  const scope = text(value) as PanelScope
  if (!['c2c', 'group', 'channel', 'dm'].includes(scope)) {
    throw new Error('scope 必须是 c2c、group、channel 或 dm')
  }
  return scope
}

function normalizePanelId(value: unknown): string {
  const panelId = text(value)
  if (!panelId) throw new Error('panelId 不能为空')
  return encodeURIComponent(panelId)
}

function requireObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label}必须是对象`)
  }
  return value as Record<string, unknown>
}

function normalizeTargetPayload(value: unknown): Record<string, unknown> {
  const payload = requireObject(value, '关联对象请求')
  if (payload.op !== 'add' && payload.op !== 'del') throw new Error('op 必须是 add 或 del')
  const userIds = Array.isArray(payload.user_openids) ? payload.user_openids.map(text).filter(Boolean) : []
  const groupIds = Array.isArray(payload.group_openids) ? payload.group_openids.map(text).filter(Boolean) : []
  if (!userIds.length && !groupIds.length) throw new Error('至少需要一个用户或群 OpenID')
  if (userIds.length > 20 || groupIds.length > 20) throw new Error('一次最多操作 20 个 OpenID')
  return {
    op: payload.op,
    ...(userIds.length ? { user_openids: userIds } : {}),
    ...(groupIds.length ? { group_openids: groupIds } : {}),
  }
}

export async function listAllQQPanels(ctx: Context, botSid: unknown, scopeValue: unknown): Promise<any[]> {
  const scope = normalizeScope(scopeValue)
  const records: any[] = []
  let cursor = ''
  for (let page = 0; page < 100; page += 1) {
    const query = new URLSearchParams({ scope, limit: '50' })
    if (cursor) query.set('cursor', cursor)
    const result = await requestQQMenuApi(ctx, botSid, `/v2/panels?${query.toString()}`, 'GET')
    if (Array.isArray(result?.records)) records.push(...result.records)
    cursor = text(result?.next_cursor)
    if (result?.is_end === true || !cursor) break
  }
  return records
}

function extractConsolePayload(args: any[]): any {
  if (!args.length) return {}
  const [first, second] = args
  if (first && typeof first === 'object' && ('id' in first || 'user' in first || 'authority' in first) && second !== undefined) {
    return second
  }
  return first || {}
}

export function registerQQMenuConsoleListeners(ctx: Context): void {
  const options = { authority: 4 }
  const console = ctx.console as any
  console.addListener('qq-menu/bots', async () => listQQMenuBots(ctx), options)
  console.addListener('qq-menu/get', async (...args: any[]) => {
    const payload = extractConsolePayload(args)
    return requestQQMenuApi(ctx, payload.botSid, '/v2/menu', 'GET')
  }, options)
  console.addListener('qq-menu/put', async (...args: any[]) => {
    const payload = extractConsolePayload(args)
    return requestQQMenuApi(ctx, payload.botSid, '/v2/menu', 'PUT', { menu: payload.menu || { items: [] } })
  }, options)
  console.addListener('qq-menu/panels/list', async (...args: any[]) => {
    const payload = extractConsolePayload(args)
    return listAllQQPanels(ctx, payload.botSid, payload.scope)
  }, options)
  console.addListener('qq-menu/panels/get', async (...args: any[]) => {
    const payload = extractConsolePayload(args)
    return requestQQMenuApi(ctx, payload.botSid, `/v2/panels/${normalizePanelId(payload.panelId)}`, 'GET')
  }, options)
  console.addListener('qq-menu/panels/create', async (...args: any[]) => {
    const payload = extractConsolePayload(args)
    return requestQQMenuApi(ctx, payload.botSid, '/v2/panels', 'POST', requireObject(payload.data, '面板配置'))
  }, options)
  console.addListener('qq-menu/panels/update', async (...args: any[]) => {
    const payload = extractConsolePayload(args)
    return requestQQMenuApi(ctx, payload.botSid, `/v2/panels/${normalizePanelId(payload.panelId)}`, 'PUT', {
      panel: requireObject(payload.panel, '面板配置'),
    })
  }, options)
  console.addListener('qq-menu/panels/delete', async (...args: any[]) => {
    const payload = extractConsolePayload(args)
    return requestQQMenuApi(ctx, payload.botSid, `/v2/panels/${normalizePanelId(payload.panelId)}`, 'DELETE')
  }, options)
  console.addListener('qq-menu/panels/target', async (...args: any[]) => {
    const payload = extractConsolePayload(args)
    return requestQQMenuApi(
      ctx,
      payload.botSid,
      `/v2/panels/${normalizePanelId(payload.panelId)}/target`,
      'PUT',
      normalizeTargetPayload(payload.data),
    )
  }, options)
}

export function apply(ctx: Context) {
  ctx.console.addEntry({
    dev: resolve(__dirname, '../client/index.ts'),
    prod: resolve(__dirname, '../dist'),
  })
  registerQQMenuConsoleListeners(ctx)
}
