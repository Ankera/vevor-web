/**
 * iconfont 项目与端的对应关系。
 * `pnpm icon <css 地址>` 会根据地址里的项目 id（font_<id>_xxx.css）自动判断是 PC 还是 M。
 */
const config = {
  pc: { projectId: '3399028', name: 'VEVOR-PC' },
  m: { projectId: '2751292', name: 'VEVOR-M' },
}

export default config
