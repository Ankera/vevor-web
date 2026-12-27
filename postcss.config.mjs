/**
 * 只对 M 端样式做 px → rem（Sass 先编译成 CSS，再经过这里）：
 *   - src/m/** 下的 scss / css（含 *.module.scss）
 *   - 其他文件（PC、公共）保持 px
 */
const config = {
  plugins: {
    'postcss-pxtorem': {
      rootValue: 100,            // 375 设计稿：100px = 1rem（与 m.css 里 html.m 的根字号对应）
      unitPrecision: 4,
      propList: ['*'],
      minPixelValue: 2,          // 1px 不转，保证细线
      exclude: /^(?!.*[\\/]src[\\/]m[\\/])/,  // 路径不含 /src/m/ 的文件一律跳过
    },
  },
}

export default config
