import { defineExtension, icons } from '@koishijs/client'
import QQMenuControl from './qq-menu-control.vue'
import QQMenuIcon from './qq-menu-icon.vue'

export default defineExtension((ctx) => {
  icons.register('qq-menu:menu-button-wide', QQMenuIcon)
  ctx.page({
    name: '机器人菜单',
    path: '/qq-menu',
    icon: 'qq-menu:menu-button-wide',
    authority: 4,
    component: QQMenuControl,
  })
})
