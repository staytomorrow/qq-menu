<template>
  <k-layout>
    <main class="menu-page">
      <header class="page-header">
        <div class="title-block">
          <h1>机器人菜单控制</h1>
          <p>管理 QQ 机器人的全局菜单与多场景指令面板</p>
        </div>
        <div class="header-controls">
          <label class="bot-select">
            <span>机器人</span>
            <select v-model="selectedBotSid" :disabled="loadingBots" @change="handleBotChange">
              <option v-for="bot in bots" :key="bot.sid" :value="bot.sid">
                {{ bot.name }} · {{ bot.selfId || bot.appId }}
              </option>
            </select>
          </label>
          <button class="icon-button" title="刷新当前数据" :disabled="busy || !selectedBotSid" @click="refreshCurrent">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8.1 8.1 0 0 0-15.5-2M4 4v5h5M4 13a8.1 8.1 0 0 0 15.5 2M20 20v-5h-5" /></svg>
          </button>
        </div>
      </header>

      <div class="module-tabs" role="tablist">
        <button :class="{ active: moduleTab === 'menu' }" @click="moduleTab = 'menu'">自定义菜单</button>
        <button :class="{ active: moduleTab === 'panels' }" @click="openPanels">指令面板</button>
      </div>

      <section v-if="notice.text" class="notice" :data-type="notice.type">
        <span>{{ notice.text }}</span>
        <button title="关闭" @click="notice.text = ''">×</button>
      </section>

      <section v-if="!bots.length && !loadingBots" class="empty-state">
        <strong>没有可用的 QQ 机器人</strong>
        <span>请先启用并连接 QQ 适配器，页面会复用适配器现有的认证信息。</span>
      </section>

      <template v-else-if="moduleTab === 'menu'">
        <section class="workspace">
          <aside class="rail">
            <header class="section-header compact">
              <div><h2>菜单项目</h2><span>{{ menu.items.length }} / 10</span></div>
              <button class="primary-button" :disabled="menu.items.length >= 10" @click="addMenuItem">＋ 添加</button>
            </header>
            <div v-if="menuLoading" class="rail-empty">正在读取菜单</div>
            <div v-else-if="!menu.items.length" class="rail-empty">暂无菜单项</div>
            <div v-else class="item-list">
              <div
                v-for="(item, index) in menu.items"
                :key="item.localId"
                class="list-item"
                :class="{ active: selectedMenuIndex === index }"
                role="button"
                tabindex="0"
                @click="selectedMenuIndex = index"
                @keydown.enter="selectedMenuIndex = index"
                @keydown.space.prevent="selectedMenuIndex = index"
              >
                <span class="item-index">{{ index + 1 }}</span>
                <span class="item-copy">
                  <strong>{{ item.name || '未命名项目' }}</strong>
                  <small>{{ menuTypeLabel(item.type) }}</small>
                </span>
                <span class="reorder-actions">
                  <button title="上移" :disabled="index === 0" @click.stop="moveItem(menu.items, index, -1)">↑</button>
                  <button title="下移" :disabled="index === menu.items.length - 1" @click.stop="moveItem(menu.items, index, 1)">↓</button>
                </span>
              </div>
            </div>
          </aside>

          <section class="editor-pane">
            <header class="section-header">
              <div><h2>菜单编辑</h2><span>当前版本 {{ menuVersion || 0 }}</span></div>
              <div class="section-actions">
                <button class="secondary-button" :disabled="busy" @click="loadMenu">重新载入</button>
                <button class="primary-button" :disabled="busy || !selectedBotSid" @click="saveMenu">
                  {{ savingMenu ? '保存中' : '保存并更换' }}
                </button>
              </div>
            </header>

            <div v-if="selectedMenuItem" class="form-panel">
              <div class="field-row two-columns">
                <label><span>按钮名称</span><input v-model="selectedMenuItem.name" maxlength="10" placeholder="例如：帮助" /></label>
                <label>
                  <span>按钮类型</span>
                  <select v-model="selectedMenuItem.type" @change="normalizeMenuItem(selectedMenuItem)">
                    <option value="send_message">发送消息</option>
                    <option value="link">跳转链接</option>
                    <option value="switch">开关</option>
                    <option value="menu">折叠菜单</option>
                  </select>
                </label>
              </div>

              <label v-if="selectedMenuItem.type === 'send_message'">
                <span>填入消息</span>
                <textarea v-model="selectedMenuItem.send_message" rows="4" placeholder="例如：/帮助"></textarea>
              </label>
              <label v-else-if="selectedMenuItem.type === 'link'">
                <span>HTTPS 链接</span>
                <input v-model="selectedMenuItem.link" type="url" placeholder="https://example.com" />
              </label>
              <div v-else-if="selectedMenuItem.type === 'switch'" class="field-row two-columns">
                <label><span>开关标识</span><input v-model="selectedMenuItem.switch.switch_id" placeholder="例如：search" /></label>
                <label class="toggle-field">
                  <span>默认状态</span>
                  <input v-model="selectedMenuItem.switch.default" type="checkbox" />
                  <strong>{{ selectedMenuItem.switch.default ? '默认开启' : '默认关闭' }}</strong>
                </label>
              </div>

              <section v-else class="sub-menu-editor">
                <header>
                  <div><strong>二级菜单</strong><span>{{ selectedMenuItem.sub_menu_items.length }} / 5</span></div>
                  <button class="secondary-button" :disabled="selectedMenuItem.sub_menu_items.length >= 5" @click="addSubMenuItem">＋ 添加子项</button>
                </header>
                <article v-for="(sub, subIndex) in selectedMenuItem.sub_menu_items" :key="sub.localId" class="sub-item">
                  <div class="sub-item-head">
                    <strong>子项 {{ subIndex + 1 }}</strong>
                    <button class="danger-link" @click="selectedMenuItem.sub_menu_items.splice(subIndex, 1)">删除</button>
                  </div>
                  <div class="field-row two-columns">
                    <label><span>名称</span><input v-model="sub.name" maxlength="14" /></label>
                    <label><span>类型</span><select v-model="sub.type"><option value="send_message">发送消息</option><option value="link">跳转链接</option></select></label>
                  </div>
                  <label v-if="sub.type === 'send_message'"><span>填入消息</span><input v-model="sub.send_message" /></label>
                  <label v-else><span>HTTPS 链接</span><input v-model="sub.link" type="url" /></label>
                </article>
              </section>

              <div class="destructive-row"><button class="danger-button" @click="removeMenuItem">删除当前菜单项</button></div>
            </div>
            <div v-else class="editor-empty">从左侧选择菜单项，或添加一个新项目。</div>
          </section>
        </section>
      </template>

      <template v-else>
        <div class="scope-tabs">
          <button v-for="scope in scopes" :key="scope.value" :class="{ active: panelScope === scope.value }" @click="changeScope(scope.value)">
            {{ scope.label }}
          </button>
        </div>
        <section class="workspace panels-workspace">
          <aside class="rail">
            <header class="section-header compact">
              <div><h2>面板列表</h2><span>{{ panelRecords.length }} 个</span></div>
              <button class="primary-button" @click="createPanelDraft">＋ 新建</button>
            </header>
            <div v-if="panelsLoading" class="rail-empty">正在读取面板</div>
            <div v-else-if="!panelRecords.length" class="rail-empty">当前场景暂无面板</div>
            <div v-else class="item-list">
              <div
                v-for="record in panelRecords"
                :key="record.panel_id"
                class="list-item panel-record"
                :class="{ active: selectedPanelId === record.panel_id }"
                role="button"
                tabindex="0"
                @click="selectPanel(record.panel_id)"
                @keydown.enter="selectPanel(record.panel_id)"
                @keydown.space.prevent="selectPanel(record.panel_id)"
              >
                <span class="panel-mark">{{ record.panel?.items?.length || 0 }}</span>
                <span class="item-copy">
                  <strong>{{ record.panel?.remark || '未命名面板' }}</strong>
                  <small>{{ record.target_type === 'specific' ? '指定对象' : '全局生效' }} · v{{ record.version || 0 }}</small>
                </span>
              </div>
            </div>
          </aside>

          <section class="editor-pane">
            <header class="section-header">
              <div>
                <h2>{{ panelDraft.panel_id ? '编辑指令面板' : '新建指令面板' }}</h2>
                <span v-if="panelDraft.panel_id">{{ panelDraft.panel_id }}</span>
                <span v-else>配置完成后创建并生效</span>
              </div>
              <div class="section-actions">
                <button v-if="panelDraft.panel_id" class="danger-button" :disabled="busy" @click="deletePanel">删除</button>
                <button class="primary-button" :disabled="busy || !selectedBotSid" @click="savePanel">
                  {{ savingPanel ? '保存中' : panelDraft.panel_id ? '保存更换' : '创建面板' }}
                </button>
              </div>
            </header>

            <div class="panel-settings">
              <div class="field-row three-columns">
                <label><span>场景</span><input :value="scopeLabel(panelScope)" disabled /></label>
                <label>
                  <span>作用范围</span>
                  <select v-model="panelDraft.target_type" :disabled="Boolean(panelDraft.panel_id) || panelScope === 'channel' || panelScope === 'dm'">
                    <option value="all">全部对象</option>
                    <option value="specific">指定对象</option>
                  </select>
                </label>
                <label><span>面板备注</span><input v-model="panelDraft.panel.remark" maxlength="255" placeholder="仅开发者可见" /></label>
              </div>

              <section v-if="panelDraft.panel_id && panelDraft.target_type === 'specific'" class="target-manager">
                <header><div><strong>关联对象</strong><span>一次最多添加或移除 20 个 OpenID</span></div></header>
                <div class="target-editor">
                  <textarea v-model="targetInput" rows="3" :placeholder="panelScope === 'c2c' ? '输入用户 OpenID，换行或逗号分隔' : '输入群 OpenID，换行或逗号分隔'"></textarea>
                  <button class="secondary-button" :disabled="targetBusy" @click="updateTargets('add')">添加</button>
                  <button class="secondary-button" :disabled="targetBusy" @click="updateTargets('del')">移除</button>
                </div>
                <div class="target-chips">
                  <span v-for="id in currentTargetIds" :key="id">{{ id }}</span>
                  <small v-if="!currentTargetIds.length">暂无关联对象</small>
                </div>
              </section>
              <section v-else-if="!panelDraft.panel_id && panelDraft.target_type === 'specific'" class="target-manager">
                <header><div><strong>初始关联对象</strong><span>最多 20 个 OpenID</span></div></header>
                <textarea v-model="targetInput" rows="3" :placeholder="panelScope === 'c2c' ? '输入用户 OpenID，换行或逗号分隔' : '输入群 OpenID，换行或逗号分隔'"></textarea>
              </section>

              <section class="panel-items-header">
                <div><h3>面板元素</h3><span>{{ panelDraft.panel.items.length }} / 20</span></div>
                <button class="secondary-button" :disabled="panelDraft.panel.items.length >= 20" @click="addPanelItem">＋ 添加元素</button>
              </section>

              <div v-if="!panelDraft.panel.items.length" class="editor-empty inline">暂无元素，添加指令或链接后保存。</div>
              <div v-else class="panel-items">
                <article v-for="(item, index) in panelDraft.panel.items" :key="item.localId" class="panel-item-card">
                  <header>
                    <span class="item-index">{{ index + 1 }}</span>
                    <strong>{{ item.name || '未命名元素' }}</strong>
                    <div class="card-actions">
                      <button title="上移" :disabled="index === 0" @click="moveItem(panelDraft.panel.items, index, -1)">↑</button>
                      <button title="下移" :disabled="index === panelDraft.panel.items.length - 1" @click="moveItem(panelDraft.panel.items, index, 1)">↓</button>
                      <button title="删除" @click="panelDraft.panel.items.splice(index, 1)">×</button>
                    </div>
                  </header>
                  <div class="field-row three-columns">
                    <label><span>名称</span><input v-model="item.name" maxlength="14" placeholder="例如：查询天气" /></label>
                    <label><span>类型</span><select v-model="item.type"><option value="command">指令</option><option value="link">链接</option></select></label>
                    <label class="toggle-field compact-toggle"><span>管理员专用</span><input v-model="item.only_admin" type="checkbox" /><strong>{{ item.only_admin ? '是' : '否' }}</strong></label>
                  </div>
                  <label><span>描述</span><input v-model="item.desc" maxlength="30" placeholder="面板中展示的简短说明" /></label>
                  <label v-if="item.type === 'link'"><span>HTTPS 链接</span><input v-model="item.link" type="url" placeholder="https://example.com" /></label>
                </article>
              </div>
            </div>
          </section>
        </section>
      </template>
    </main>
  </k-layout>
</template>

<script lang="ts" setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { send } from '@koishijs/client'

type MenuType = 'send_message' | 'link' | 'switch' | 'menu'
type PanelScope = 'c2c' | 'group' | 'channel' | 'dm'

interface BotInfo { sid: string; selfId: string; name: string; appId: string; status: string }
interface SubMenuItem { localId: string; name: string; type: 'send_message' | 'link'; send_message: string; link: string }
interface MenuItem { localId: string; name: string; type: MenuType; send_message: string; link: string; switch: { switch_id: string; default: boolean }; sub_menu_items: SubMenuItem[] }
interface PanelItem { localId: string; name: string; desc: string; type: 'command' | 'link'; only_admin: boolean; link: string }

const moduleTab = ref<'menu' | 'panels'>('menu')
const bots = ref<BotInfo[]>([])
const selectedBotSid = ref('')
const loadingBots = ref(true)
const menuLoading = ref(false)
const panelsLoading = ref(false)
const savingMenu = ref(false)
const savingPanel = ref(false)
const targetBusy = ref(false)
const menuVersion = ref(0)
const selectedMenuIndex = ref(-1)
const panelScope = ref<PanelScope>('c2c')
const panelRecords = ref<any[]>([])
const selectedPanelId = ref('')
const targetInput = ref('')
const notice = reactive({ type: 'success', text: '' })
const scopes = [
  { value: 'c2c' as const, label: '单聊' },
  { value: 'group' as const, label: '群聊' },
  { value: 'channel' as const, label: '文字子频道' },
  { value: 'dm' as const, label: '频道私信' },
]

const menu = reactive<{ items: MenuItem[] }>({ items: [] })
const panelDraft = reactive<any>(emptyPanelDraft())
const selectedMenuItem = computed(() => menu.items[selectedMenuIndex.value] || null)
const currentTargetIds = computed<string[]>(() => panelScope.value === 'c2c' ? panelDraft.user_openids || [] : panelDraft.group_openids || [])
const busy = computed(() => menuLoading.value || panelsLoading.value || savingMenu.value || savingPanel.value || targetBusy.value)

function uid(): string { return Math.random().toString(36).slice(2, 10) }
function emptyMenuItem(): MenuItem { return { localId: uid(), name: '', type: 'send_message', send_message: '', link: '', switch: { switch_id: '', default: false }, sub_menu_items: [] } }
function emptySubMenuItem(): SubMenuItem { return { localId: uid(), name: '', type: 'send_message', send_message: '', link: '' } }
function emptyPanelItem(): PanelItem { return { localId: uid(), name: '', desc: '', type: 'command', only_admin: false, link: '' } }
function emptyPanelDraft(): any { return { panel_id: '', scope: 'c2c', target_type: 'all', panel: { items: [], remark: '' }, user_openids: [], group_openids: [], version: 0 } }

function showNotice(text: string, type = 'success') { notice.text = text; notice.type = type }
function errorText(error: any): string { return error?.message || error?.response?.data?.message || String(error || '操作失败') }
function menuTypeLabel(type: MenuType): string { return ({ send_message: '发送消息', link: '链接', switch: '开关', menu: '折叠菜单' })[type] }
function scopeLabel(scope: PanelScope): string { return scopes.find(item => item.value === scope)?.label || scope }

function normalizeSubMenuItem(raw: any): SubMenuItem {
  return { localId: uid(), name: String(raw?.name || ''), type: raw?.type === 'link' ? 'link' : 'send_message', send_message: String(raw?.send_message || ''), link: String(raw?.link || '') }
}

function normalizeMenuItem(raw: any): MenuItem {
  const item = raw as MenuItem
  item.localId ||= uid()
  item.name ||= ''
  if (!['send_message', 'link', 'switch', 'menu'].includes(item.type)) item.type = 'send_message'
  item.send_message ||= ''
  item.link ||= ''
  item.switch = { switch_id: String(item.switch?.switch_id || ''), default: Boolean(item.switch?.default) }
  item.sub_menu_items = Array.isArray(item.sub_menu_items) ? item.sub_menu_items.map(normalizeSubMenuItem) : []
  return item
}

function normalizePanelItem(raw: any): PanelItem {
  return { localId: uid(), name: String(raw?.name || ''), desc: String(raw?.desc || ''), type: raw?.type === 'link' ? 'link' : 'command', only_admin: Boolean(raw?.only_admin), link: String(raw?.link || '') }
}

function moveItem<T>(items: T[], index: number, delta: number) {
  const next = index + delta
  if (next < 0 || next >= items.length) return
  const [item] = items.splice(index, 1)
  items.splice(next, 0, item)
  if (items === menu.items) selectedMenuIndex.value = next
}

function addMenuItem() { if (menu.items.length < 10) { menu.items.push(emptyMenuItem()); selectedMenuIndex.value = menu.items.length - 1 } }
function removeMenuItem() { if (selectedMenuIndex.value < 0) return; menu.items.splice(selectedMenuIndex.value, 1); selectedMenuIndex.value = Math.min(selectedMenuIndex.value, menu.items.length - 1) }
function addSubMenuItem() { if (selectedMenuItem.value && selectedMenuItem.value.sub_menu_items.length < 5) selectedMenuItem.value.sub_menu_items.push(emptySubMenuItem()) }
function addPanelItem() { if (panelDraft.panel.items.length < 20) panelDraft.panel.items.push(emptyPanelItem()) }

function cleanMenuItem(item: MenuItem): any {
  const base: any = { name: item.name.trim(), type: item.type }
  if (item.type === 'send_message') base.send_message = item.send_message
  if (item.type === 'link') base.link = item.link.trim()
  if (item.type === 'switch') base.switch = { switch_id: item.switch.switch_id.trim(), default: Boolean(item.switch.default) }
  if (item.type === 'menu') base.sub_menu_items = item.sub_menu_items.map(sub => sub.type === 'link'
    ? { name: sub.name.trim(), type: sub.type, link: sub.link.trim() }
    : { name: sub.name.trim(), type: sub.type, send_message: sub.send_message })
  return base
}

function cleanPanelItem(item: PanelItem): any {
  const result: any = { name: item.name.trim(), desc: item.desc.trim(), type: item.type, only_admin: Boolean(item.only_admin) }
  if (item.type === 'link') result.link = item.link.trim()
  return result
}

function validateHttps(url: string, label: string) { if (url && !/^https:\/\//i.test(url)) throw new Error(`${label}必须以 https:// 开头`) }
function qqTextLength(value: string): number { return [...value].reduce((total, char) => total + (/^[\x00-\x7F]$/.test(char) ? 1 : 2), 0) }
function validateQQTextLength(value: string, limit: number, label: string) { if (qqTextLength(value) > limit) throw new Error(`${label}超过 ${limit} 个字符（中文按 2 个字符计算）`) }

function validateMenu() {
  for (const [index, item] of menu.items.entries()) {
    if (!item.name.trim()) throw new Error(`第 ${index + 1} 个菜单项缺少名称`)
    validateQQTextLength(item.name.trim(), 10, `第 ${index + 1} 个菜单项名称`)
    if (item.type === 'link') validateHttps(item.link, `第 ${index + 1} 个菜单项链接`)
    if (item.type === 'switch' && !item.switch.switch_id.trim()) throw new Error(`第 ${index + 1} 个菜单项缺少开关标识`)
    for (const [subIndex, sub] of item.sub_menu_items.entries()) {
      if (!sub.name.trim()) throw new Error(`第 ${index + 1} 个菜单的子项 ${subIndex + 1} 缺少名称`)
      validateQQTextLength(sub.name.trim(), 14, `第 ${index + 1} 个菜单的子项 ${subIndex + 1} 名称`)
      if (sub.type === 'link') validateHttps(sub.link, `子项 ${subIndex + 1} 链接`)
    }
  }
}

function parseTargets(): string[] { return [...new Set(targetInput.value.split(/[\s,，]+/).map(item => item.trim()).filter(Boolean))] }

async function loadBots() {
  loadingBots.value = true
  try {
    bots.value = await send('qq-menu/bots') as BotInfo[]
    if (!bots.value.some(bot => bot.sid === selectedBotSid.value)) selectedBotSid.value = bots.value[0]?.sid || ''
  } catch (error) { showNotice(errorText(error), 'error') } finally { loadingBots.value = false }
}

async function loadMenu() {
  if (!selectedBotSid.value) return
  menuLoading.value = true
  try {
    const result: any = await send('qq-menu/get', { botSid: selectedBotSid.value })
    menuVersion.value = Number(result?.version || 0)
    menu.items = Array.isArray(result?.menu?.items) ? result.menu.items.map((item: any) => normalizeMenuItem({ ...item })) : []
    selectedMenuIndex.value = menu.items.length ? Math.min(Math.max(selectedMenuIndex.value, 0), menu.items.length - 1) : -1
  } catch (error) { showNotice(errorText(error), 'error') } finally { menuLoading.value = false }
}

async function saveMenu() {
  try {
    validateMenu()
    savingMenu.value = true
    const result: any = await send('qq-menu/put', { botSid: selectedBotSid.value, menu: { items: menu.items.map(cleanMenuItem) } })
    menuVersion.value = Number(result?.version || menuVersion.value)
    showNotice(`自定义菜单已保存，当前版本 ${menuVersion.value}`)
    await loadMenu()
  } catch (error) { showNotice(errorText(error), 'error') } finally { savingMenu.value = false }
}

function resetPanelDraft(value?: any) {
  const source = value || emptyPanelDraft()
  Object.assign(panelDraft, {
    ...emptyPanelDraft(),
    ...source,
    panel: { remark: String(source?.panel?.remark || ''), items: Array.isArray(source?.panel?.items) ? source.panel.items.map(normalizePanelItem) : [] },
    user_openids: Array.isArray(source?.user_openids) ? [...source.user_openids] : [],
    group_openids: Array.isArray(source?.group_openids) ? [...source.group_openids] : [],
  })
  targetInput.value = ''
}

async function loadPanels(selectId = selectedPanelId.value) {
  if (!selectedBotSid.value) return
  panelsLoading.value = true
  try {
    panelRecords.value = await send('qq-menu/panels/list', { botSid: selectedBotSid.value, scope: panelScope.value }) as any[]
    if (selectId && panelRecords.value.some(record => record.panel_id === selectId)) await selectPanel(selectId)
    else if (panelRecords.value.length) await selectPanel(panelRecords.value[0].panel_id)
    else createPanelDraft()
  } catch (error) { showNotice(errorText(error), 'error') } finally { panelsLoading.value = false }
}

async function selectPanel(panelId: string) {
  selectedPanelId.value = panelId
  try {
    const result = await send('qq-menu/panels/get', { botSid: selectedBotSid.value, panelId })
    resetPanelDraft(result)
  } catch (error) { showNotice(errorText(error), 'error') }
}

function createPanelDraft() {
  selectedPanelId.value = ''
  resetPanelDraft({ ...emptyPanelDraft(), scope: panelScope.value, target_type: 'all' })
}

function validatePanel() {
  if (panelDraft.panel.items.length > 20) throw new Error('面板元素不能超过 20 个')
  for (const [index, item] of panelDraft.panel.items.entries()) {
    if (!item.name.trim()) throw new Error(`第 ${index + 1} 个面板元素缺少名称`)
    validateQQTextLength(item.name.trim(), 14, `第 ${index + 1} 个面板元素名称`)
    validateQQTextLength(item.desc.trim(), 30, `第 ${index + 1} 个面板元素描述`)
    if (item.type === 'link') validateHttps(item.link, `第 ${index + 1} 个面板元素链接`)
  }
}

async function savePanel() {
  try {
    validatePanel()
    const targets = parseTargets()
    if (!panelDraft.panel_id && panelDraft.target_type === 'specific' && !targets.length) throw new Error('指定对象面板至少需要一个 OpenID')
    if (targets.length > 20) throw new Error('一次最多提交 20 个 OpenID')
    savingPanel.value = true
    const panel = { remark: panelDraft.panel.remark.trim(), items: panelDraft.panel.items.map(cleanPanelItem) }
    if (panelDraft.panel_id) {
      await send('qq-menu/panels/update', { botSid: selectedBotSid.value, panelId: panelDraft.panel_id, panel })
      showNotice('指令面板已保存并更换')
      await loadPanels(panelDraft.panel_id)
    } else {
      const data: any = { scope: panelScope.value, target_type: panelDraft.target_type, panel }
      if (panelDraft.target_type === 'specific') data[panelScope.value === 'c2c' ? 'user_openids' : 'group_openids'] = targets
      const result: any = await send('qq-menu/panels/create', { botSid: selectedBotSid.value, data })
      showNotice('指令面板已创建')
      await loadPanels(result?.panel_id || '')
    }
  } catch (error) { showNotice(errorText(error), 'error') } finally { savingPanel.value = false }
}

async function deletePanel() {
  if (!panelDraft.panel_id || !window.confirm('确定删除这个指令面板？该操作无法撤销。')) return
  savingPanel.value = true
  try {
    await send('qq-menu/panels/delete', { botSid: selectedBotSid.value, panelId: panelDraft.panel_id })
    showNotice('指令面板已删除')
    selectedPanelId.value = ''
    await loadPanels()
  } catch (error) { showNotice(errorText(error), 'error') } finally { savingPanel.value = false }
}

async function updateTargets(op: 'add' | 'del') {
  const ids = parseTargets()
  if (!ids.length) return showNotice('请输入至少一个 OpenID', 'error')
  if (ids.length > 20) return showNotice('一次最多操作 20 个 OpenID', 'error')
  targetBusy.value = true
  try {
    await send('qq-menu/panels/target', {
      botSid: selectedBotSid.value,
      panelId: panelDraft.panel_id,
      data: { op, [panelScope.value === 'c2c' ? 'user_openids' : 'group_openids']: ids },
    })
    showNotice(op === 'add' ? '关联对象已添加' : '关联对象已移除')
    await selectPanel(panelDraft.panel_id)
  } catch (error) { showNotice(errorText(error), 'error') } finally { targetBusy.value = false }
}

async function openPanels() { moduleTab.value = 'panels'; if (!panelRecords.value.length && selectedBotSid.value) await loadPanels() }
async function changeScope(scope: PanelScope) { panelScope.value = scope; await loadPanels('') }
async function handleBotChange() { panelRecords.value = []; selectedPanelId.value = ''; await refreshCurrent() }
async function refreshCurrent() { if (moduleTab.value === 'menu') await loadMenu(); else await loadPanels() }

onMounted(async () => { await loadBots(); if (selectedBotSid.value) await loadMenu() })
</script>

<style scoped>
.menu-page {
  --menu-fg: #243229;
  --menu-fg-muted: #68766d;
  --menu-border: #cbd5ce;
  --menu-bg: #fff;
  height: 100%;
  overflow-y: auto;
  padding: 22px;
  color: var(--menu-fg);
  background: #f4f6f4;
  color-scheme: light;
}
.page-header, .section-header, .sub-menu-editor header, .panel-items-header, .target-manager header { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.page-header { margin-bottom: 16px; }
.title-block h1, .section-header h2, .panel-items-header h3 { margin: 0; letter-spacing: 0; }
.title-block h1 { font-size: 24px; }
.title-block p, .section-header span, .panel-items-header span, .target-manager span { margin: 5px 0 0; color: var(--menu-fg-muted); font-size: 13px; }
.header-controls, .section-actions, .target-editor, .card-actions, .reorder-actions { display: flex; align-items: center; gap: 8px; }
.bot-select { display: flex; align-items: center; gap: 9px; }
.bot-select span, label > span { color: var(--menu-fg-muted); font-size: 13px; }
button, input, select, textarea { font: inherit; }
button { color: inherit; cursor: pointer; }
button:disabled { cursor: not-allowed; opacity: .45; }
input, select, textarea { width: 100%; min-width: 0; box-sizing: border-box; color: var(--menu-fg); border: 1px solid var(--menu-border); border-radius: 6px; background: var(--menu-bg); outline: none; }
input, select { height: 38px; padding: 0 10px; }
textarea { padding: 10px; resize: vertical; line-height: 1.5; }
input:focus, select:focus, textarea:focus { border-color: #3f7253; box-shadow: 0 0 0 2px rgba(63, 114, 83, .12); }
.bot-select select { width: 250px; }
.icon-button { display: grid; place-items: center; width: 38px; height: 38px; padding: 0; border: 1px solid var(--menu-border); border-radius: 6px; background: var(--menu-bg); }
.icon-button svg { width: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.module-tabs, .scope-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--menu-border); }
.module-tabs { margin-bottom: 16px; }
.module-tabs button, .scope-tabs button { min-width: 108px; padding: 10px 16px; border: 0; border-bottom: 2px solid transparent; background: transparent; }
.module-tabs button.active, .scope-tabs button.active { color: #255638; border-bottom-color: #3f7253; font-weight: 700; }
.scope-tabs { margin: -4px 0 14px; }
.notice { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 14px; padding: 11px 14px; border: 1px solid rgba(54, 120, 74, .35); border-radius: 6px; color: #255638; background: #e9f3eb; }
.notice[data-type='error'] { color: #842b25; border-color: rgba(170, 64, 54, .35); background: #f8e9e7; }
.notice button { border: 0; background: transparent; font-size: 20px; line-height: 1; }
.empty-state, .editor-empty, .rail-empty { display: grid; place-items: center; gap: 6px; min-height: 180px; color: var(--menu-fg-muted); text-align: center; }
.workspace { display: grid; grid-template-columns: minmax(250px, 310px) minmax(0, 1fr); min-height: 650px; border: 1px solid var(--menu-border); border-radius: 8px; overflow: hidden; background: var(--menu-bg); }
.rail { min-width: 0; overflow: hidden; border-right: 1px solid var(--menu-border); background: #f8faf8; }
.editor-pane { min-width: 0; }
.section-header { min-width: 0; min-height: 70px; padding: 0 18px; box-sizing: border-box; border-bottom: 1px solid var(--menu-border); }
.section-header.compact { padding: 0 14px; }
.section-header > div:first-child { min-width: 0; }
.section-header > div:first-child span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.section-header h2 { font-size: 17px; }
.primary-button, .secondary-button, .danger-button { min-height: 36px; padding: 7px 13px; border-radius: 6px; }
.primary-button { color: #fff; border: 1px solid #346347; background: #3f7253; }
.secondary-button { border: 1px solid var(--menu-border); background: var(--menu-bg); }
.danger-button { color: #8b2d27; border: 1px solid rgba(166, 61, 51, .35); background: rgba(166, 61, 51, .06); }
.item-list { display: grid; min-width: 0; width: 100%; padding: 8px; box-sizing: border-box; gap: 5px; overflow: hidden; }
.list-item { display: flex; align-items: center; min-width: 0; width: 100%; min-height: 58px; padding: 9px; box-sizing: border-box; overflow: hidden; border: 1px solid transparent; border-radius: 6px; }
.list-item:hover { background: rgba(72, 100, 79, .06); }
.list-item:focus-visible { outline: 2px solid rgba(63, 114, 83, .45); outline-offset: 1px; }
.list-item.active { border-color: rgba(63, 114, 83, .3); background: #e8f0e9; }
.item-index, .panel-mark { display: grid; place-items: center; flex: 0 0 28px; width: 28px; height: 28px; border-radius: 5px; color: #31583d; background: #d9e7dc; font-size: 12px; font-weight: 700; }
.panel-mark { color: #31516f; background: #dde5ef; }
.item-copy { display: grid; min-width: 0; gap: 3px; margin-left: 9px; flex: 1; }
.item-copy strong, .item-copy small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item-copy small { color: var(--menu-fg-muted); }
.reorder-actions { flex: 0 0 auto; }
.reorder-actions button, .card-actions button { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 4px; background: transparent; }
.form-panel, .panel-settings { display: grid; align-content: start; gap: 16px; padding: 20px; }
label { display: grid; gap: 6px; min-width: 0; }
.field-row { display: grid; gap: 14px; }
.two-columns { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.three-columns { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.toggle-field { grid-template-columns: auto 42px 1fr; align-items: center; align-content: end; }
.toggle-field > span { grid-column: 1 / -1; }
.toggle-field input { width: 38px; height: 22px; accent-color: #3f7253; }
.toggle-field strong { font-size: 13px; }
.sub-menu-editor, .target-manager { display: grid; gap: 12px; padding: 14px; border: 1px solid var(--menu-border); border-radius: 7px; background: #fafbfa; }
.sub-menu-editor header > div, .target-manager header > div { display: grid; gap: 3px; }
.sub-menu-editor header span { color: var(--menu-fg-muted); font-size: 12px; }
.sub-item { display: grid; gap: 12px; padding: 13px; border: 1px solid var(--menu-border); border-radius: 6px; background: var(--menu-bg); }
.sub-item-head { display: flex; justify-content: space-between; }
.danger-link { padding: 0; color: #9a3830; border: 0; background: transparent; }
.destructive-row { padding-top: 4px; border-top: 1px solid var(--menu-border); }
.panel-items-header { padding-top: 4px; }
.panel-items-header h3 { font-size: 16px; }
.panel-items { display: grid; gap: 12px; }
.panel-item-card { display: grid; gap: 13px; padding: 15px; border: 1px solid var(--menu-border); border-radius: 7px; background: #fafbfa; }
.panel-item-card > header { display: flex; align-items: center; gap: 10px; }
.panel-item-card > header strong { flex: 1; }
.compact-toggle { align-content: start; }
.target-editor { align-items: stretch; }
.target-editor textarea { flex: 1; }
.target-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.target-chips span { max-width: 100%; padding: 5px 8px; border: 1px solid #d0ddd3; border-radius: 4px; color: #31583d; background: #eef5ef; overflow-wrap: anywhere; }
.target-chips small { color: var(--menu-fg-muted); }
.editor-empty.inline { min-height: 120px; border: 1px dashed var(--menu-border); border-radius: 7px; }
@media (max-width: 1050px) { .three-columns { grid-template-columns: 1fr 1fr; } }
@media (max-width: 760px) {
  .menu-page { padding: 12px; }
  .page-header { align-items: flex-start; flex-direction: column; }
  .header-controls, .bot-select, .bot-select select { width: 100%; }
  .bot-select { flex: 1; }
  .workspace { grid-template-columns: 1fr; min-height: 0; }
  .rail { max-height: 340px; overflow-y: auto; border-right: 0; border-bottom: 1px solid var(--menu-border); }
  .section-header { align-items: flex-start; flex-direction: column; padding: 14px; }
  .section-actions { width: 100%; }
  .section-actions button { flex: 1; }
  .two-columns, .three-columns { grid-template-columns: 1fr; }
  .target-editor { flex-wrap: wrap; }
  .target-editor textarea { flex-basis: 100%; }
  .module-tabs button, .scope-tabs button { flex: 1; min-width: 0; padding-inline: 6px; }
}
</style>
